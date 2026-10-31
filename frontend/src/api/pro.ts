import { api } from './index';

export const subscriptionsApi = {
  plans: () => api.get('/subscriptions/plans'),
  me: () => api.get('/subscriptions/me'),
  subscribe: () => api.post('/subscriptions/pro'),
  cancel: () => api.delete('/subscriptions/pro'),
  updateProfile: (data: { profileTheme?: string; profileLinks?: Array<{ label: string; url: string }> }) =>
    api.patch('/subscriptions/profile', data),
};

export const scheduledApi = {
  list: () => api.get('/scheduled-posts'),
  create: (data: { caption: string; visibility?: string; scheduledAt?: string }) => api.post('/scheduled-posts', data),
  update: (id: string, data: { caption?: string; visibility?: string; scheduledAt?: string | null }) =>
    api.patch(`/scheduled-posts/${id}`, data),
  remove: (id: string) => api.delete(`/scheduled-posts/${id}`),
  publish: (id: string) => api.post(`/scheduled-posts/${id}/publish`),
};

export const pinApi = {
  pin: (postId: string) => api.post(`/posts/${postId}/pin`),
  unpin: (postId: string) => api.delete(`/posts/${postId}/pin`),
};
