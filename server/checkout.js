const { annualLease, check, validSignature } = require('./lease');

module.exports = function registerCheckout({ app, verifyToken, mongoose, Property, Booking, Cart, razorpay }) {
  const Purchase = mongoose.model('RentalPurchase', new mongoose.Schema({
    _id: String, userId: mongoose.Schema.Types.ObjectId, amount: Number,
    paymentId: String, expiresAt: Date, bookings: [mongoose.Schema.Types.ObjectId],
    cartItems: [mongoose.Schema.Types.ObjectId]
  }));


  function post(path, handler) {
    app.post('/api/' + path, verifyToken, async (req, res) => {
      try {
        await Promise.all([Purchase.init(), Booking.init()]);
        res.json(await handler(req.user.userId, req.body));
      } catch (error) {
        const status = error.publicStatus || 503;
        const message = error.publicStatus ? error.message : 'Checkout unavailable. If charged, contact support before retrying.';
        if (!error.publicStatus) console.error('Checkout failed', error.name, error.code);
        res.status(status).json({ success: false, message });
      }
    });
  }

  post('payment/create-order', async (userId, body) => {
    const cart = await Cart.findOne({ userId });
    check(cart?.items.length, 'Cart is empty.', 400);
    const amount = cart.items.reduce((sum, item) => sum + Math.round(item.totalPrice * 100), 0);
    check(Number.isSafeInteger(amount) && amount > 0 && amount === body.amount, 'Refresh the cart.');
    const order = await razorpay.orders.create({ amount, currency: 'INR', payment_capture: 1 });
    const expiresAt = new Date(Date.now() + 15 * 60_000);
    await mongoose.connection.transaction(async session => {
      const bookings = [];
      for (const item of cart.items) {
        // Serialize reservations on this property, including concurrent first bookings.
        const property = await Property.findOneAndUpdate(
          { _id: item.propertyId }, { $inc: { reservationVersion: 1 } }, { session, new: true }
        );
        const lease = annualLease(item, property);
        check(item.totalPrice === lease.totalPrice, 'Rent changed. Add the property again.');
        const conflict = await Booking.exists({
          propertyId: item.propertyId, checkIn: { $lt: lease.checkOut }, checkOut: { $gt: lease.checkIn },
          $or: [{ paymentStatus: 'paid' }, { paymentStatus: 'pending', holdUntil: { $gt: new Date() } }]
        }).session(session);
        check(!conflict, 'Dates already reserved. Choose another year or wait for the hold to expire.');
        const booking = new Booking({ ...lease, userId, paymentStatus: 'pending', holdUntil: expiresAt });
        await booking.save({ session });
        bookings.push(booking._id);
      }
      await new Purchase({ _id: order.id, userId, amount, bookings, expiresAt,
        cartItems: cart.items.map(item => item._id) }).save({ session });
    });
    return { success: true, order };
  });

  post('payment/verify', async (userId, body) => {
    const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature } = body;
    check(typeof orderId === 'string' && typeof paymentId === 'string' &&
      validSignature(orderId, paymentId, razorpay_signature, process.env.RAZORPAY_KEY_SECRET),
      'Payment could not be verified.', 400);
    const payment = await razorpay.payments.fetch(paymentId);
    await mongoose.connection.transaction(async session => {
      const purchase = await Purchase.findOne({ _id: orderId, userId }).session(session);
      check(purchase && payment.order_id === orderId && payment.id === paymentId &&
        payment.status === 'captured' && payment.currency === 'INR' && Number(payment.amount) === purchase.amount,
        'Payment not confirmed. Contact support if charged.');
      if (purchase.paymentId === paymentId) return;
      check(!purchase.paymentId && purchase.expiresAt > new Date(), 'Hold expired. Contact support for reconciliation.');
      for (const id of purchase.bookings) {
        const booking = await Booking.findById(id).session(session);
        check(booking && booking.paymentStatus === 'pending', 'Reservation changed.');
        const property = await Property.findOneAndUpdate(
          { _id: booking.propertyId, available: true, sold: { $ne: true } },
          { $inc: { reservationVersion: 1 } }, { session }
        );
        check(property, 'Property unavailable. Contact support for reconciliation.');
        check(booking.holdUntil > new Date(), 'Hold expired. Contact support if charged.');
        booking.paymentStatus = 'paid';
        await booking.save({ session });
      }
      purchase.paymentId = paymentId;
      await purchase.save({ session });
      await Cart.updateOne({ userId }, { $pull: { items: { _id: { $in: purchase.cartItems } } } }, { session });
    });
    return { success: true, paymentId };
  });

  // Retain the existing client's final confirmation request as a read-only receipt.
  post('bookings/from-cart', async (userId, { paymentId }) => {
    check(typeof paymentId === 'string' && paymentId.length, 'Payment required.', 400);
    const purchase = await Purchase.findOne({ userId, paymentId });
    check(purchase, 'No confirmed order.');
    const bookings = await Booking.find({ userId, _id: { $in: purchase.bookings }, paymentStatus: 'paid' });
    return { bookings, message: 'Bookings confirmed' };
  });
};
