# Checkout rollout

Use a MongoDB replica set or Atlas, MONGODB_URI, JWT_SECRET, RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET. Set the matching frontend key. Run the checkout tests with node --test server/checkout.test.cjs.

Annual leases use January 1 to January 1 exclusive at 12 times monthly rent. An order holds the cart for 15 minutes. Only a captured payment for that order can confirm the reservation. The cart callback reads the saved receipt. Reconcile historical sold flags, existing paid bookings and any late captures before switching over. A late capture or interrupted callback requires manual review with Razorpay. No webhook or automatic refund is configured. Test the entire flow with a staging database and Razorpay test keys before release.

Removing tracked environment files does not remove old commits. Rotate any previously exposed credentials. Set environment variables through your deployment platform.
