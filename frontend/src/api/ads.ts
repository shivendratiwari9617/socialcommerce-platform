import { api } from './index';

export const adsApi = {
  wallet: () => api.get('/ads/wallet'),
  topUp: (amountUsd: number) => api.post('/ads/wallet/topup', { amountUsd }),
  campaigns: () => api.get('/ads/campaigns'),
  getCampaign: (id: string) => api.get(`/ads/campaigns/${id}`),
  createCampaign: (data: any) => api.post('/ads/campaigns', data),
  updateCampaign: (id: string, data: any) => api.patch(`/ads/campaigns/${id}`, data),
  setStatus: (id: string, status: 'active' | 'paused') => api.post(`/ads/campaigns/${id}/status`, { status }),
  uploadImage: (id: string, file: File) => {
    const fd = new FormData();
    fd.append('image', file);
    return api.post(`/ads/campaigns/${id}/image`, fd, { headers: { 'Content-Type': undefined } });
  },
  report: (id: string, days = 30) => api.get(`/ads/campaigns/${id}/report`, { params: { days } }),
  serve: (placement: 'home' | 'discover') => api.get('/ads/serve', { params: { placement } }),
  view: (impressionId: string) => api.post(`/ads/impressions/${impressionId}/view`),
  click: (impressionId: string) => api.post(`/ads/impressions/${impressionId}/click`),
  hide: (campaignId: string) => api.post(`/ads/campaigns/${campaignId}/hide`),
  pendingReview: () => api.get('/ads/admin/review'),
  review: (id: string, decision: 'approve' | 'reject', note?: string) => api.post(`/ads/admin/${id}/review`, { decision, note }),
};
