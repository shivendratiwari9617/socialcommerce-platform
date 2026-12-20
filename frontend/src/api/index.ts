import axios from 'axios';
import { useAuthStore } from '../store/auth.store';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  headers: { 'Content-Type': 'application/json' },
});

// Attach JWT token to every request
api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Auto-refresh on 401
api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original._retry) {
      original._retry = true;
      const { refreshToken, setTokens, logout } = useAuthStore.getState();
      if (refreshToken) {
        try {
          const res = await axios.post(`${api.defaults.baseURL}/auth/refresh`, { refreshToken });
          const { accessToken, refreshToken: newRefresh } = res.data.data.tokens;
          setTokens(accessToken, newRefresh);
          original.headers.Authorization = `Bearer ${accessToken}`;
          return api(original);
        } catch {
          logout();
        }
      } else {
        logout();
      }
    }
    return Promise.reject(error);
  },
);

// ── Auth ─────────────────────────────────────────────────────────────
export const authApi = {
  register: (data: any) => api.post('/auth/register', data),
  login: (data: any) => api.post('/auth/login', data),
  refresh: (refreshToken: string) => api.post('/auth/refresh', { refreshToken }),
  logout: () => api.post('/auth/logout'),
  forgotPassword: (email: string) => api.post('/auth/forgot-password', { email }),
  resetPassword: (token: string, password: string) => api.post('/auth/reset-password', { token, password }),
  verifyEmail: (token: string) => api.post('/auth/verify-email', { token }),
  resendVerification: () => api.post('/auth/resend-verification'),
  googleAuth: () => window.location.assign(`/api/auth/google`),
};

// ── Users ─────────────────────────────────────────────────────────────
export const usersApi = {
  me: () => api.get('/users/me'),
  getById: (id: string) => api.get(`/users/${id}`),
  getByUsername: (username: string) => api.get(`/users/username/${username}`),
  update: (id: string, data: any) => api.patch(`/users/${id}`, data),
  uploadAvatar: (id: string, file: File) => {
    const fd = new FormData(); fd.append('file', file);
    // Unset the instance's default JSON Content-Type so axios sends FormData as multipart (with an auto boundary) instead of serializing it to JSON.
    return api.post(`/users/${id}/avatar`, fd, { headers: { 'Content-Type': undefined } });
  },
  uploadCover: (id: string, file: File) => {
    const fd = new FormData(); fd.append('file', file);
    return api.post(`/users/${id}/cover`, fd, { headers: { 'Content-Type': undefined } });
  },
  getSuggested: (id: string) => api.get(`/users/${id}/suggested`),
};

// ── Posts ─────────────────────────────────────────────────────────────
export const postsApi = {
  create: (data: FormData) => api.post('/posts', data, { headers: { 'Content-Type': undefined } }),
  getById: (id: string) => api.get(`/posts/${id}`),
  getByUser: (userId: string, params?: any) => api.get(`/posts/user/${userId}`, { params }),
  delete: (id: string) => api.delete(`/posts/${id}`),
  getMedia: (id: string) => api.get(`/posts/${id}/media`),
  repost: (id: string, caption?: string) => api.post(`/posts/${id}/repost`, { caption }),
};

// ── Feed ──────────────────────────────────────────────────────────────
export const feedApi = {
  home: (params?: any) => api.get('/feed/home', { params }),
  discover: (params?: any) => api.get('/feed/discover', { params }),
  userFeed: (userId: string, params?: any) => api.get(`/feed/user/${userId}`, { params }),
};

// ── Social ────────────────────────────────────────────────────────────
export const socialApi = {
  follow: (userId: string) => api.post(`/social/follow/${userId}`),
  unfollow: (userId: string) => api.delete(`/social/follow/${userId}`),
  getFollowers: (userId: string, params?: any) => api.get(`/social/followers/${userId}`, { params }),
  getFollowing: (userId: string, params?: any) => api.get(`/social/following/${userId}`, { params }),
  getConnectionRequests: (params?: any) => api.get('/social/connection-requests', { params }),
  requestConnection: (userId: string) => api.post(`/social/connections/${userId}/request`),
  acceptConnectionRequest: (userId: string) => api.post(`/social/connections/${userId}/accept`),
  declineConnectionRequest: (userId: string) => api.delete(`/social/connections/${userId}`),
  likePost: (postId: string) => api.post(`/social/like/${postId}`),
  unlikePost: (postId: string) => api.delete(`/social/like/${postId}`),
  addComment: (postId: string, data: any) => api.post(`/social/comment/${postId}`, data),
  editComment: (commentId: string, content: string) => api.patch(`/social/comment/${commentId}`, { content }),
  deleteComment: (commentId: string) => api.delete(`/social/comment/${commentId}`),
  getComments: (postId: string, params?: any) => api.get(`/social/comments/${postId}`, { params }),
  getReplies: (commentId: string, params?: any) => api.get(`/social/comments/${commentId}/replies`, { params }),
  savePost: (postId: string) => api.post(`/social/save/${postId}`),
  unsavePost: (postId: string) => api.delete(`/social/save/${postId}`),
  getSaved: (params?: any) => api.get('/social/saved', { params }),
  sharePost: (postId: string, recipientIds: string[], message?: string) =>
    api.post(`/social/share/${postId}`, { recipientIds, message }),
};

// ── Stories ───────────────────────────────────────────────────────────
export const storiesApi = {
  create: (data: FormData) => api.post('/stories', data, { headers: { 'Content-Type': undefined } }),
  getFeed: () => api.get('/stories/feed'),
  getByUser: (userId: string) => api.get(`/stories/user/${userId}`),
  view: (id: string) => api.post(`/stories/${id}/view`),
  like: (id: string) => api.post(`/stories/${id}/like`),
  unlike: (id: string) => api.delete(`/stories/${id}/like`),
  reply: (id: string, content: string) => api.post(`/stories/${id}/reply`, { content }),
};

// ── Messaging / Communications ─────────────────────────────────────────
export const messagingApi = {
  getConversations: (params?: any) => api.get('/messaging/conversations', { params }),
  startConversation: (userId: string) => api.post('/messaging/conversations', { userId }),
  getMessages: (convId: string, params?: any) => api.get(`/messaging/conversations/${convId}/messages`, { params }),
  sendMessage: (convId: string, content: string) => api.post(`/messaging/conversations/${convId}/messages`, { content }),
  editMessage: (convId: string, messageId: string, content: string) => api.patch(`/messaging/conversations/${convId}/messages/${messageId}`, { content }),
  deleteMessage: (convId: string, messageId: string) => api.delete(`/messaging/conversations/${convId}/messages/${messageId}`),
  markRead: (convId: string) => api.post(`/messaging/conversations/${convId}/read`),
  getCallHistory: (params?: any) => api.get('/messaging/calls', { params }),
};

// ── Search ────────────────────────────────────────────────────────────
export const searchApi = {
  search: (q: string, limit?: number) => api.get('/search', { params: { q, limit } }),
  users: (q: string) => api.get('/search/users', { params: { q } }),
  posts: (q: string) => api.get('/search/posts', { params: { q } }),
  hashtags: (q: string) => api.get('/search/hashtags', { params: { q } }),
  businesses: (q: string) => api.get('/search/businesses', { params: { q } }),
  hashtagPosts: (tag: string, page?: number) => api.get(`/search/hashtag/${tag}/posts`, { params: { page } }),
};

// ── Notifications ─────────────────────────────────────────────────────
export const notifApi = {
  get: (params?: any) => api.get('/notifications', { params }),
  unreadCount: () => api.get('/notifications/unread-count'),
  markRead: (id: string) => api.patch(`/notifications/${id}/read`),
  markAllRead: () => api.patch('/notifications/read-all'),
};

// ── Business ──────────────────────────────────────────────────────────
export const businessApi = {
  createProfile: (data: any) => api.post('/business/profile', data),
  getMyProfile: () => api.get('/business/profile/me'),
  getById: (id: string) => api.get(`/business/profile/${id}`),
  updateProfile: (id: string, data: any) => api.patch(`/business/profile/${id}`, data),
  createProduct: (bizId: string, data: FormData) => api.post(`/business/profile/${bizId}/products`, data, { headers: { 'Content-Type': undefined } }),
  getProducts: (bizId: string, params?: any) => api.get(`/business/profile/${bizId}/products`, { params }),
  getProductsForOwner: (bizId: string, params?: any) => api.get(`/business/profile/${bizId}/products/manage`, { params }),
  updateProduct: (id: string, data: any) => api.patch(`/business/products/${id}`, data),
  archiveProduct: (id: string) => api.delete(`/business/products/${id}`),
  getProduct: (id: string) => api.get(`/business/products/${id}`),
};

// ── Commerce ──────────────────────────────────────────────────────────
export const commerceApi = {
  getConfig: () => api.get('/commerce/config'),
  createOrder: (data: any, idempotencyKey?: string) =>
    api.post('/commerce/orders', data, idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : undefined),
  confirmOrder: (id: string) => api.post(`/commerce/orders/${id}/confirm`),
  getOrder: (id: string) => api.get(`/commerce/orders/${id}`),
  getBusinessOrders: (bizId: string, params?: any) => api.get(`/commerce/orders/business/${bizId}`, { params }),
  updateOrderStatus: (id: string, status: string) => api.patch(`/commerce/orders/${id}/status`, { status }),
  getBusinessBookings: (bizId: string, params?: any) => api.get(`/commerce/bookings/business/${bizId}`, { params }),
  updateBookingStatus: (id: string, status: string) => api.patch(`/commerce/bookings/${id}/status`, { status }),
  getMyOrders: (params?: any) => api.get('/commerce/orders/me', { params }),
  createBooking: (data: any) => api.post('/commerce/bookings', data),
  getMyBookings: (params?: any) => api.get('/commerce/bookings/me', { params }),
  getTransactions: (params?: any) => api.get('/commerce/transactions', { params }),
  createTip: (data: { recipientId: string; amount: number; postId?: string }) => api.post('/commerce/tips', data),
  confirmTip: (id: string, paymentIntentId?: string) => api.post(`/commerce/tips/${id}/confirm`, { paymentIntentId }),
};

// ── Analytics ─────────────────────────────────────────────────────────
export const analyticsApi = {
  insights: (days?: number) => api.get('/analytics/me/insights', { params: { days } }),
  businessDashboard: (bizId: string, days?: number) => api.get(`/analytics/business/${bizId}/dashboard`, { params: { days } }),
  topPosts: (limit?: number) => api.get('/analytics/me/top-posts', { params: { limit } }),
};

// ── Moderation ────────────────────────────────────────────────────────
export const moderationApi = {
  block: (userId: string) => api.post(`/moderation/block/${userId}`),
  unblock: (userId: string) => api.delete(`/moderation/block/${userId}`),
  mute: (userId: string) => api.post(`/moderation/mute/${userId}`),
  report: (data: any) => api.post('/moderation/report', data),
  getQueue: (params?: any) => api.get('/moderation/queue', { params }),
  reviewReport: (id: string, data: any) => api.post(`/moderation/queue/${id}/review`, data),
};
