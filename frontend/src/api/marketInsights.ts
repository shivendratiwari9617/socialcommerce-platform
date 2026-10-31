import { api } from './index';

export interface ReportParams {
  days?: number;
  groupBy?: 'category' | 'city';
  interval?: 'day' | 'week' | 'month';
  city?: string;
  limit?: number;
}

export const marketApi = {
  consent: () => api.get('/market-insights/consent'),
  setConsent: (granted: boolean) => api.put('/market-insights/consent', { granted }),
  meta: () => api.get('/market-insights/meta'),
  commerce: (params: ReportParams) => api.get('/market-insights/commerce', { params }),
  hashtags: (params: ReportParams) => api.get('/market-insights/hashtags', { params }),
  // Authenticated download, so a plain link cannot be used
  downloadCsv: async (report: 'commerce' | 'hashtags', params: ReportParams) => {
    const res = await api.get(`/market-insights/${report}`, { params: { ...params, format: 'csv' }, responseType: 'blob' });
    const url = URL.createObjectURL(res.data as Blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `market-${report}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  },
  keys: () => api.get('/market-insights/api-keys'),
  createKey: (name: string) => api.post('/market-insights/api-keys', { name }),
  revokeKey: (id: string) => api.delete(`/market-insights/api-keys/${id}`),
  subscriptions: () => api.get('/market-insights/subscriptions'),
  subscribe: (data: { report: 'commerce' | 'hashtags'; frequency: 'weekly' | 'monthly'; groupBy?: 'category' | 'city' }) =>
    api.post('/market-insights/subscriptions', data),
  sendNow: (id: string) => api.post(`/market-insights/subscriptions/${id}/send`),
  unsubscribe: (id: string) => api.delete(`/market-insights/subscriptions/${id}`),
};
