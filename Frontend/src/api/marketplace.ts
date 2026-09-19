import axios from 'axios';

// Relative so requests go through the Vite proxy. A hardcoded localhost URL
// would point a phone at itself.
const API_BASE_URL = '/api/marketplace';

const getAuthHeaders = () => {
  const token = localStorage.getItem('token');
  return {
    headers: {
      Authorization: `Bearer ${token}`
    }
  };
};

// ==========================================
// FARMER FUNCTIONS
// ==========================================

export const addProduct = async (data: any): Promise<any> => {
  const response = await axios.post(`${API_BASE_URL}/farmer/products`, data, getAuthHeaders());
  return response.data;
};

export const getFarmerProducts = async (): Promise<any[]> => {
  const response = await axios.get(`${API_BASE_URL}/farmer/products`, getAuthHeaders());
  return response.data as any[];
};

// ==========================================
// FARM MANAGER FUNCTIONS
// ==========================================

export const getPendingProducts = async (): Promise<any[]> => {
  const response = await axios.get(`${API_BASE_URL}/manager/pending-products`, getAuthHeaders());
  return response.data as any[];
};

export const approveProduct = async (id: string, data: any): Promise<any> => {
  const response = await axios.put(`${API_BASE_URL}/manager/products/${id}/approve`, data, getAuthHeaders());
  return response.data;
};

export const rejectProduct = async (id: string, data: any): Promise<any> => {
  const response = await axios.put(`${API_BASE_URL}/manager/products/${id}/reject`, data, getAuthHeaders());
  return response.data;
};

export const getManagerOrders = async (): Promise<any[]> => {
  const response = await axios.get(`${API_BASE_URL}/manager/orders`, getAuthHeaders());
  return response.data as any[];
};

export const markOrderReceived = async (id: string): Promise<any> => {
  const response = await axios.patch(`${API_BASE_URL}/manager/orders/${id}/received`, {}, getAuthHeaders());
  return response.data;
};

export const cancelManagerOrder = async (id: string): Promise<any> => {
  const response = await axios.patch(`${API_BASE_URL}/manager/orders/${id}/cancel`, {}, getAuthHeaders());
  return response.data;
};

// ==========================================
// CUSTOMER FUNCTIONS
// ==========================================

export const getMarketplaceProducts = async (params?: any): Promise<any[]> => {
  const response = await axios.get(`${API_BASE_URL}/products`, {
    params
  });
  return response.data as any[];
};

export const addToCart = async (data: any): Promise<any> => {
  const response = await axios.post(`${API_BASE_URL}/cart/add`, data, getAuthHeaders());
  return response.data;
};

export const removeFromCart = async (cartItemId: string): Promise<any> => {
  const response = await axios.delete(`${API_BASE_URL}/cart/item/${cartItemId}`, getAuthHeaders());
  return response.data;
};

export const viewCart = async (): Promise<any> => {
  const response = await axios.get(`${API_BASE_URL}/cart`, getAuthHeaders());
  return response.data;
};

export const createPayhereCheckout = async (data?: any): Promise<{ action: string; fields: Record<string, string>; orderNumber: string; advanceAmount: number }> => {
  const response = await axios.post(`${API_BASE_URL}/orders/payhere/checkout`, data || {}, getAuthHeaders());
  return response.data as any;
};

export const confirmPayhereOrder = async (orderNumber: string): Promise<any> => {
  const response = await axios.post(`${API_BASE_URL}/orders/payhere/confirm`, { orderNumber }, getAuthHeaders());
  return response.data;
};

export const cancelPayhereOrder = async (orderNumber: string): Promise<any> => {
  const response = await axios.post(`${API_BASE_URL}/orders/payhere/cancel`, { orderNumber }, getAuthHeaders());
  return response.data;
};

export const placeOrder = async (data?: any): Promise<any> => {
  const response = await axios.post(`${API_BASE_URL}/orders/create`, data || {}, getAuthHeaders());
  return response.data;
};

export const getOrderHistory = async (): Promise<any[]> => {
  const response = await axios.get(`${API_BASE_URL}/orders/customer/history`, getAuthHeaders());
  return response.data as any[];
};

// ==========================================
// SUPERADMIN FUNCTIONS
// ==========================================

export const getMarketplaceStats = async (): Promise<any> => {
  const response = await axios.get(`${API_BASE_URL}/admin/stats`, getAuthHeaders());
  return response.data;
};

export const getAdminOrders = async (): Promise<any[]> => {
  const response = await axios.get(`${API_BASE_URL}/admin/orders`, getAuthHeaders());
  return response.data as any[];
};
