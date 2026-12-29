const test = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const register = require('./checkout');

test('checkout requires capture, retries safely and refuses overlapping leases', async () => {
  // In-memory route doubles. Real transaction isolation is tested separately.
  const routes = new Map(), bookings = [], orders = new Map();
  class Purchase {
    constructor(fields) { Object.assign(this, fields); }
    static init() {}
    static findOne(query) {
      return { session: () => orders.get(query._id) };
    }
    async save() { orders.set(this._id, this); }
  }
  class Booking {
    constructor(fields) { Object.assign(this, fields); this._id = bookings.length; }
    static init() {}
    static exists(query) {
      return {session: () => bookings.some(b=> b.propertyId===query.propertyId &&
        b.checkIn < query.checkIn.$lt && b.checkOut > query.checkOut.$gt)};
    }
    static findById(id) { return {session:()=>bookings[id]}; }
    async save() { bookings[this._id]=this; }
  }
  const item = { _id: 'line', propertyId:'home', checkIn:'2090-01-01', checkOut:'2091-01-01', totalPrice:12000 };
  const payment = { id:'p', order_id:'o', amount:1200000, status:'pending', currency:'INR' };
  let cleared = 0;
  register({
    app:{post:(name,auth,fn)=>routes.set(name,fn)}, verifyToken:()=>{},
    mongoose:{model:()=>Purchase, Schema:class {static Types={ObjectId:String}},
      connection:{transaction:fn=>fn({})}},
    Cart:{findOne:()=>({items:[item]}), updateOne:()=>{cleared++;}},
    Property:{findOneAndUpdate:()=>({_id:'home',price:1000,available:true}),updateOne:()=>{}},
    Booking, razorpay:{orders:{create:()=>({id:'o'})},payments:{fetch:()=>payment}}
  });
  async function call(path,body) {
    let code=200;
    const res={status(n){code=n;return res},json(){}};
    await routes.get('/api/payment/'+path)({user:{userId:'renter'},body},res);
    return code;
  }
  const secret='local-test-only';
  process.env.RAZORPAY_KEY_SECRET=secret;
  const proof={razorpay_payment_id:'p',razorpay_order_id:'o',
    razorpay_signature:createHmac('sha256',secret).update('o|p').digest('hex')};
  assert.equal(await call('create-order',{amount:1200000}),200);
  assert.equal(await call('verify',proof),409);
  assert.equal(cleared,0);
  payment.status='captured';
  assert.equal(await call('verify',proof),200);
  assert.equal(await call('verify',proof),200);
  assert.equal(bookings[0].paymentStatus,'paid');
  assert.equal(cleared,1);
  assert.equal(await call('create-order',{amount:1200000}),409);
});
