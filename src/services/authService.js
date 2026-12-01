import { apiRequest, clearCsrfCache } from './apiClient';

export const authService = {
  async getMe() {
    return apiRequest('/api/auth/me');
  },

  async login(credentials) {
    clearCsrfCache();
    return apiRequest('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    });
  },

  async register(userData) {
    clearCsrfCache();
    return apiRequest('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(userData),
    });
  },

  async logout() {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } finally {
      clearCsrfCache();
    }
  },

  async requestPasswordReset(email) {
    return apiRequest('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async resetPassword({ token, password, confirmPassword }) {
    return apiRequest('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, password, confirmPassword }),
    });
  },

  async getProfile() {
    return apiRequest('/api/profile');
  },

  async updatePreferences(category, preferences) {
    return apiRequest('/api/profile', {
      method: 'PUT',
      body: JSON.stringify({ preferences: { [category]: preferences } }),
    });
  },

  async updateAllPreferences(preferences, { onboardingCompleted = true } = {}) {
    return apiRequest('/api/profile', {
      method: 'PUT',
      body: JSON.stringify({ onboardingCompleted, preferences }),
    });
  },

  async changePassword({ currentPassword, newPassword, confirmNewPassword }) {
    return apiRequest('/api/profile/password', {
      method: 'PUT',
      body: JSON.stringify({ currentPassword, newPassword, confirmNewPassword }),
    });
  },

  async deleteAccount({ password }) {
    return apiRequest('/api/profile', {
      method: 'DELETE',
      body: JSON.stringify({ password }),
    });
  },
};
