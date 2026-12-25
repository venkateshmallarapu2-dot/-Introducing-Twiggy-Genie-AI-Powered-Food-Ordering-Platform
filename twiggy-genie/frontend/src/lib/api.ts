import axios from 'axios';

/**
 * All browser requests go through /api/proxy/* which Next.js server forwards to the backend.
 * This way the browser never needs to reach localhost:4000 directly — it only talks to
 * the same host the frontend is served from.
 */
function getBaseUrl() {
  if (typeof window === 'undefined') {
    // Server-side: call backend directly
    return (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1');
  }
  // Browser-side: go through the Next.js proxy
  return '/api/proxy';
}

export const api = axios.create({
  baseURL: getBaseUrl(),
});

// Attach token from localStorage
api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('tg_token');
    if (token) config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Auth
export const authApi = {
  register: (body: { email: string; password: string; name: string; phone?: string; city?: string; diet?: string; allergens?: string[] }) =>
    api.post('/auth/register', body).then(r => r.data),
  login: (body: { email: string; password: string }) =>
    api.post('/auth/login', body).then(r => r.data),
  getProfile: () => api.get('/auth/profile').then(r => r.data),
  updateProfile: (body: object) => api.put('/auth/profile', body).then(r => r.data),
};

// Restaurants
export const restaurantApi = {
  list: (params?: object) => api.get('/restaurants', { params }).then(r => r.data),
  get: (id: string) => api.get(`/restaurants/${id}`).then(r => r.data),
  menu: (id: string, params?: object) => api.get(`/restaurants/${id}/menu`, { params }).then(r => r.data),
  reviews: (id: string) => api.get(`/restaurants/${id}/reviews`).then(r => r.data),
};

// Cart
export const cartApi = {
  view: () => api.get('/cart').then(r => r.data),
  add: (dish_id: string, quantity?: number) => api.post('/cart/items', { dish_id, quantity }).then(r => r.data),
  update: (dish_id: string, quantity: number) => api.put('/cart/items', { dish_id, quantity }).then(r => r.data),
  clear: () => api.delete('/cart').then(r => r.data),
};

// Orders
export const orderApi = {
  preview: (body?: { promo_code?: string; payment_method?: string; delivery_instructions?: string }) =>
    api.post('/orders/preview', body ?? {}).then(r => r.data),
  promos: () => api.get('/orders/promos').then(r => r.data),
  place: (confirmation_id: string, address?: {
    delivery_address?: string;
    house_number?: string;
    street?: string;
    area?: string;
    landmark?: string;
    contact_phone?: string;
    dest_lat?: number;
    dest_lng?: number;
  }, extras?: {
    promo_code?: string;
    delivery_instructions?: string;
    payment_method?: string;
    payment?: { payment_id: string; receipt: string };
    confirmed_high_value?: boolean;
  }) =>
    api.post('/orders', { confirmation_id, ...address, ...extras }).then(r => r.data),
  list: () => api.get('/orders').then(r => r.data),
  get: (id: string) => api.get(`/orders/${id}`).then(r => r.data),
  cancel: (id: string) => api.delete(`/orders/${id}`).then(r => r.data),
  trackUrl: (id: string) => `/api/proxy/orders/${id}/track`,
  rider: (id: string) => api.get(`/orders/${id}/rider`).then(r => r.data),
  reorder: (id: string) => api.post(`/orders/${id}/reorder`).then(r => r.data),
  rate: (id: string, body: {
    restaurant_rating: number;
    rider_rating?: number;
    review_text?: string;
    photos?: string[];
  }) => api.post(`/orders/${id}/rate`, body).then(r => r.data),
  getRating: (id: string) => api.get(`/orders/${id}/rate`).then(r => r.data),
  invoice: (id: string) => api.get(`/orders/${id}/invoice`).then(r => r.data),
  reportIssue: (id: string, body: { type: string; message: string; item_names?: string[] }) =>
    api.post(`/orders/${id}/issues`, body).then(r => r.data),
  requestRefund: (id: string, body: { reason: string; detail?: string; amount?: number }) =>
    api.post(`/orders/${id}/refund`, body).then(r => r.data),
};

// Payments (checkout)
export const paymentApi = {
  methods: () => api.get('/payments/methods').then(r => r.data),
  initiate: (body: { confirmation_id: string; method: string; promo_code?: string }) =>
    api.post('/payments/initiate', body).then(r => r.data),
  verify: (body: { payment_id: string; otp: string }) =>
    api.post('/payments/verify', body).then(r => r.data),
};

// Notifications (new)
export const notificationApi = {
  list: () => api.get('/notifications').then(r => r.data),
  markRead: (ids?: string[]) => api.put('/notifications/read', { ids: ids ?? [] }).then(r => r.data),
  remove: (id: string) => api.delete(`/notifications/${id}`).then(r => r.data),
};

// Settings (new)
export const settingsApi = {
  update: (body: object) => api.put('/settings', body).then(r => r.data),
  changePassword: (current_password: string, new_password: string) =>
    api.post('/settings/password', { current_password, new_password }).then(r => r.data),
  listAddresses: () => api.get('/settings/addresses').then(r => r.data),
  addAddress: (body: object) => api.post('/settings/addresses', body).then(r => r.data),
  updateAddress: (id: string, body: object) => api.put(`/settings/addresses/${id}`, body).then(r => r.data),
  deleteAddress: (id: string) => api.delete(`/settings/addresses/${id}`).then(r => r.data),
};

// Support (new)
export const supportApi = {
  createTicket: (body: object) => api.post('/support/tickets', body).then(r => r.data),
  listTickets: () => api.get('/support/tickets').then(r => r.data),
};

// Restaurant staff dashboard (new)
export const staffApi = {
  listOrders: () => api.get('/restaurant/orders').then(r => r.data),
  accept: (orderId: string) => api.post(`/restaurant/orders/${orderId}/accept`).then(r => r.data),
  reject: (orderId: string, reason: string) => api.post(`/restaurant/orders/${orderId}/reject`, { reason }).then(r => r.data),
  prepare: (orderId: string) => api.post(`/restaurant/orders/${orderId}/prepare`).then(r => r.data),
  ready: (orderId: string) => api.post(`/restaurant/orders/${orderId}/ready`).then(r => r.data),
  handover: (orderId: string) => api.post(`/restaurant/orders/${orderId}/handover`).then(r => r.data),
};

// Rider delivery app (new)
export const riderApi = {
  listOrders: () => api.get('/rider/orders').then(r => r.data),
  accept: (orderId: string) => api.post(`/rider/orders/${orderId}/accept`).then(r => r.data),
  arrivedRestaurant: (orderId: string) => api.post(`/rider/orders/${orderId}/arrived-restaurant`).then(r => r.data),
  pickedUp: (orderId: string) => api.post(`/rider/orders/${orderId}/picked-up`).then(r => r.data),
  startDelivery: (orderId: string) => api.post(`/rider/orders/${orderId}/start-delivery`).then(r => r.data),
  reached: (orderId: string) => api.post(`/rider/orders/${orderId}/reached`).then(r => r.data),
  delivered: (orderId: string) => api.post(`/rider/orders/${orderId}/delivered`).then(r => r.data),
  sendLocation: (lat: number, lng: number) => api.post('/rider/location', { lat, lng }).then(r => r.data),
};
