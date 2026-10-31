import { api } from './index';

export const growthApi = {
  deals: (limit = 24) => api.get('/growth/deals', { params: { limit } }),
  setDeal: (productId: string, dealPrice: number, endsAt: string) => api.put(`/growth/deals/${productId}`, { dealPrice, endsAt }),
  clearDeal: (productId: string) => api.delete(`/growth/deals/${productId}`),
  loyalty: () => api.get('/growth/loyalty'),
  programme: () => api.get('/growth/affiliate/programme'),
  setProgramme: (ratePercent: number) => api.put('/growth/affiliate/programme', { ratePercent }),
  programmeProducts: (limit = 24) => api.get('/growth/affiliate/products', { params: { limit } }),
  taggable: () => api.get('/growth/taggable-products'),
  links: () => api.get('/growth/affiliate/links'),
  createLink: (productId: string) => api.post('/growth/affiliate/links', { productId }),
  earnings: () => api.get('/growth/affiliate/earnings'),
  visit: (code: string) => api.post(`/growth/affiliate/visit/${encodeURIComponent(code)}`),
  postProducts: (postId: string) => api.get(`/posts/${postId}/products`),
};
