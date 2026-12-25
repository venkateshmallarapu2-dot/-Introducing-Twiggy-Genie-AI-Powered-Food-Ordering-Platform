import { Router } from 'express';
import { register, login, getProfile, updateProfile } from '../controllers/authController';
import { listRestaurants, getRestaurant, getMenu } from '../controllers/restaurantController';
import { viewCart, addToCart, updateCartItem, clearCart } from '../controllers/cartController';
import { previewOrder, placeOrder, getOrders, getOrder, cancelOrder, trackOrder } from '../controllers/orderController';
import {
  listPaymentMethods, listPromos, initiatePayment, verifyPayment,
} from '../controllers/checkoutController';
import {
  rateOrder, getOrderRating, listRestaurantReviews, reorderItems, getOrderInvoice,
  reportOrderIssue, requestRefund, listOrderRefunds,
} from '../controllers/aftercareController';
import { getNotifications, markRead, deleteNotification } from '../controllers/notificationController';
import { updateSettings, changePassword, listAddresses, addAddress, updateAddress, deleteAddress } from '../controllers/settingsController';
import { getRider } from '../controllers/riderController';
import { createTicket, listTickets } from '../controllers/supportController';
import {
  listStaffOrders, acceptStaffOrder, rejectStaffOrder, startPreparing, markFoodReady, handOverToRider,
} from '../controllers/staffController';
import {
  listRiderOrders, acceptDelivery, arrivedAtRestaurant, pickedUpOrder,
  startDelivery, reachedCustomer, markDelivered, updateRiderGps,
} from '../controllers/riderOpsController';
import { authenticate, attachUser, loadRole, requireRole } from '../middleware/auth';

const router = Router();

// ── Auth ─────────────────────────────────────────────────────────────────────
router.post('/auth/register', register);
router.post('/auth/login', login);
router.get('/auth/profile', authenticate, getProfile);
router.put('/auth/profile', authenticate, updateProfile);

// ── Settings (new) ───────────────────────────────────────────────────────────
router.put('/settings', authenticate, updateSettings);
router.post('/settings/password', authenticate, changePassword);
router.get('/settings/addresses', authenticate, listAddresses);
router.post('/settings/addresses', authenticate, addAddress);
router.put('/settings/addresses/:id', authenticate, updateAddress);
router.delete('/settings/addresses/:id', authenticate, deleteAddress);

// ── Notifications (new) ──────────────────────────────────────────────────────
router.get('/notifications', authenticate, getNotifications);
router.put('/notifications/read', authenticate, markRead);
router.delete('/notifications/:id', authenticate, deleteNotification);

// ── Restaurants (public) ─────────────────────────────────────────────────────
router.get('/restaurants', listRestaurants);
router.get('/restaurants/:id', getRestaurant);
router.get('/restaurants/:id/menu', getMenu);
router.get('/restaurants/:id/reviews', listRestaurantReviews);

// ── Cart (private) ───────────────────────────────────────────────────────────
router.get('/cart', authenticate, viewCart);
router.post('/cart/items', authenticate, attachUser, addToCart);
router.put('/cart/items', authenticate, updateCartItem);
router.delete('/cart', authenticate, clearCart);

// ── Checkout: offers, payment methods, secure payment verification ──────────
router.get('/payments/methods', listPaymentMethods);
router.post('/payments/initiate', authenticate, initiatePayment);
router.post('/payments/verify', authenticate, verifyPayment);

// ── Orders (private) ─────────────────────────────────────────────────────────
// NOTE: /orders/promos must stay above the /orders/:id routes
router.get('/orders/promos', authenticate, listPromos);
router.post('/orders/preview', authenticate, previewOrder);
router.post('/orders', authenticate, placeOrder);
router.get('/orders', authenticate, getOrders);
// ── After delivery: ratings, reviews, reorder, invoice, issues, refunds ──────
router.post('/orders/:id/rate', authenticate, rateOrder);
router.get('/orders/:id/rate', authenticate, getOrderRating);
router.post('/orders/:id/reorder', authenticate, reorderItems);
router.get('/orders/:id/invoice', authenticate, getOrderInvoice);
router.post('/orders/:id/issues', authenticate, reportOrderIssue);
router.post('/orders/:id/refund', authenticate, requestRefund);
router.get('/orders/:id/refunds', authenticate, listOrderRefunds);
router.get('/orders/:id', authenticate, getOrder);
router.delete('/orders/:id', authenticate, cancelOrder);
router.get('/orders/:id/track', trackOrder);     // accepts ?token= for EventSource
router.get('/orders/:id/rider', authenticate, getRider);  // new rider endpoint

// ── Support tickets (new) ───────────────────────────────────────────────────
router.post('/support/tickets', authenticate, createTicket);
router.get('/support/tickets', authenticate, listTickets);

// ── Restaurant staff dashboard (role: restaurant) ───────────────────────────
router.get('/restaurant/orders', authenticate, loadRole, requireRole('restaurant'), listStaffOrders);
router.post('/restaurant/orders/:id/accept',    authenticate, loadRole, requireRole('restaurant'), acceptStaffOrder);
router.post('/restaurant/orders/:id/reject',    authenticate, loadRole, requireRole('restaurant'), rejectStaffOrder);
router.post('/restaurant/orders/:id/prepare',  authenticate, loadRole, requireRole('restaurant'), startPreparing);
router.post('/restaurant/orders/:id/ready',     authenticate, loadRole, requireRole('restaurant'), markFoodReady);
router.post('/restaurant/orders/:id/handover',  authenticate, loadRole, requireRole('restaurant'), handOverToRider);

// ── Rider delivery app (role: rider) ─────────────────────────────────────────
router.get('/rider/orders',                     authenticate, loadRole, requireRole('rider'), listRiderOrders);
router.post('/rider/orders/:id/accept',         authenticate, loadRole, requireRole('rider'), acceptDelivery);
router.post('/rider/orders/:id/arrived-restaurant', authenticate, loadRole, requireRole('rider'), arrivedAtRestaurant);
router.post('/rider/orders/:id/picked-up',      authenticate, loadRole, requireRole('rider'), pickedUpOrder);
router.post('/rider/orders/:id/start-delivery', authenticate, loadRole, requireRole('rider'), startDelivery);
router.post('/rider/orders/:id/reached',        authenticate, loadRole, requireRole('rider'), reachedCustomer);
router.post('/rider/orders/:id/delivered',      authenticate, loadRole, requireRole('rider'), markDelivered);
router.post('/rider/location',                  authenticate, loadRole, requireRole('rider'), updateRiderGps);

export default router;
