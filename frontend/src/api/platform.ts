import { api } from './index';

export const flagsApi = { list: () => api.get('/flags') };

export const supportApi = {
  mine: () => api.get('/support/tickets'),
  get: (id: string) => api.get(`/support/tickets/${id}`),
  create: (data: { subject: string; category: string; body: string }) => api.post('/support/tickets', data),
  reply: (id: string, body: string) => api.post(`/support/tickets/${id}/messages`, { body }),
  close: (id: string) => api.post(`/support/tickets/${id}/close`),
  // staff
  queue: (status = 'open') => api.get('/support/admin/tickets', { params: { status } }),
  getAny: (id: string) => api.get(`/support/admin/tickets/${id}`),
  staffReply: (id: string, body: string, status?: 'pending' | 'solved') => api.post(`/support/admin/tickets/${id}/reply`, { body, status }),
};

export const adminApi = {
  users: (params: { q?: string; status?: string; role?: string; page?: number }) => api.get('/admin/users', { params }),
  suspend: (id: string, reason: string) => api.post(`/admin/users/${id}/suspend`, { reason }),
  reactivate: (id: string) => api.post(`/admin/users/${id}/reactivate`),
  setRole: (id: string, role: string) => api.patch(`/admin/users/${id}/role`, { role }),
  flags: () => api.get('/admin/flags'),
  setFlag: (key: string, enabled: boolean, note?: string) => api.put(`/admin/flags/${key}`, { enabled, note }),
  audit: (params: { action?: string; limit?: number }) => api.get('/admin/audit', { params }),
};

export const privacyApi = {
  deleteAccount: (password: string, confirm: string) => api.delete('/privacy/account', { data: { password, confirm } }),
  downloadExport: async () => {
    const res = await api.get('/privacy/export', { responseType: 'blob' });
    const url = URL.createObjectURL(res.data as Blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `my-data-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  },
};
