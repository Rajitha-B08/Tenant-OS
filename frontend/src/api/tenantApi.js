import axiosClient from "./axiosClient.js";

// Returns { slug, name, status } for the tenant in the X-Tenant header
export async function fetchCurrentTenant() {
  const response = await axiosClient.get("/tenants/current");
  return response.data.data;
}