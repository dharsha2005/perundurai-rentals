const { createHmac, timingSafeEqual } = require('node:crypto');

function check(ok, message, status = 409) {
  if (!ok) throw Object.assign(new Error(message), { publicStatus: status });
}

// The property form offers whole calendar years. Checkout is exclusive.
function annualLease(item, property) {
  const start = new Date(item.checkIn);
  const end = new Date(item.checkOut);
  const year = start.getUTCFullYear();
  check(start.getTime() === Date.UTC(year, 0, 1) &&
        end.getTime() === Date.UTC(year + 1, 0, 1) && end > new Date(),
        'Choose a current or future calendar year.', 400);
  check(property && property.available && !property.sold, 'Property unavailable.');
  const paise = Math.round(property.price * 100) * 12;
  check(Number.isSafeInteger(paise) && paise > 0, 'Invalid monthly price.');
  return { propertyId: property._id, checkIn: start, checkOut: end, totalPrice: paise / 100 };
}

function validSignature(orderId, paymentId, signature, secret) {
  if (!secret || typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac('sha256', secret).update(orderId + '|' + paymentId).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

module.exports = { annualLease, check, validSignature };
