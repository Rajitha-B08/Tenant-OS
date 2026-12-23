import axios from "axios";
import { getSubdomain } from "../utils/getSubdomain.js";

const axiosClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

// Tell the backend which tenant each request is for (the tenant comes from the subdomain)
axiosClient.interceptors.request.use((config) => {
  const tenant = getSubdomain(window.location.hostname);

  if (tenant) {
    config.headers["X-Tenant"] = tenant;
  }

  return config;
});

export default axiosClient;