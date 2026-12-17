
import {
  getReturnsByCompany,
  getReturnById as getReturnByIdRepository,
  createReturnRequest,
  reviewReturnRequest,
  confirmReturnPickup,
  receiveReturn,
  inspectReturn,
  resolveReturn,
  completeReturn,
  cancelReturn,
} from "../repositories/return.repository";

// Get all returns for the logged-in company
export const getReturns = async (companyId: string) => {
  return getReturnsByCompany(companyId);
};

// Get one return request
export const getReturnById = async (
  returnId: string,
  companyId: string
) => {
  return getReturnByIdRepository(returnId, companyId);
};

// Create return request - Buyer
export const createReturn = async (
  companyId: string,
  userId: string,
  data: Parameters<typeof createReturnRequest>[2]
) => {
  return createReturnRequest(companyId, userId, data);
};

// Review return request - Seller
export const reviewReturn = async (
  returnId: string,
  companyId: string,
  userId: string,
  data: Parameters<typeof reviewReturnRequest>[3]
) => {
  return reviewReturnRequest(returnId, companyId, userId, data);
};

// Confirm pickup - Buyer
export const confirmPickup = async (
  returnId: string,
  companyId: string,
  userId: string,
  items: Parameters<typeof confirmReturnPickup>[3]
) => {
  return confirmReturnPickup(returnId, companyId, userId, items);
};

// Receive returned medicines - Seller
export const receiveReturnItems = async (
  returnId: string,
  companyId: string,
  userId: string,
  data: Parameters<typeof receiveReturn>[3]
) => {
  return receiveReturn(returnId, companyId, userId, data);
};

// Inspect returned medicines - Seller
export const inspectReturnItems = async (
  returnId: string,
  companyId: string,
  userId: string,
  data: Parameters<typeof inspectReturn>[3]
) => {
  return inspectReturn(returnId, companyId, userId, data);
};

// Process refund, credit note, or replacement - Seller
export const resolveReturnRequest = async (
  returnId: string,
  companyId: string,
  userId: string,
  data: Parameters<typeof resolveReturn>[3]
) => {
  return resolveReturn(returnId, companyId, userId, data);
};

// Complete return - Seller
export const completeReturnRequest = async (
  returnId: string,
  companyId: string,
  userId: string
) => {
  return completeReturn(returnId, companyId, userId);
};

// Cancel return - Buyer
export const cancelReturnRequest = async (
  returnId: string,
  companyId: string,
  userId: string,
  remarks?: string
) => {
  return cancelReturn(returnId, companyId, userId, remarks);
};
