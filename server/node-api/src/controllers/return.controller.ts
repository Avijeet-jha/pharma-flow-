
import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.middleware";

import {
  getReturns,
  getReturnById,
  createReturn,
  reviewReturn,
  confirmPickup,
  receiveReturnItems,
  inspectReturnItems,
  resolveReturnRequest,
  completeReturnRequest,
  cancelReturnRequest,
} from "../services/return.service";

const getActor = (req: AuthRequest) => {
  const companyId = req.user?.companyId;
  const userId = req.user?.userId;

  if (!companyId || !userId) {
    throw new Error("Authenticated company user required");
  }

  return { companyId, userId };
};

const handleError = (res: Response, error: unknown) => {
  const message =
    error instanceof Error ? error.message : String(error);

  const status = message.includes("not found") ? 404 : 400;

  return res.status(status).json({
    success: false,
    message,
  });
};

// GET /api/returns
export const getReturnsController = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { companyId } = getActor(req);
    const returns = await getReturns(companyId);

    return res.status(200).json({
      success: true,
      data: returns,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

// GET /api/returns/:returnId
export const getReturnByIdController = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { companyId } = getActor(req);
    const result = await getReturnById(
      String(String(req.params.returnId)),
      companyId
    );

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

// POST /api/returns
export const createReturnController = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { companyId, userId } = getActor(req);
    const result = await createReturn(
      companyId,
      userId,
      req.body
    );

    return res.status(201).json({
      success: true,
      message: "Return request created successfully",
      data: result,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

// PATCH /api/returns/:returnId/review
export const reviewReturnController = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { companyId, userId } = getActor(req);
    const result = await reviewReturn(
      String(String(req.params.returnId)),
      companyId,
      userId,
      req.body
    );

    return res.status(200).json({
      success: true,
      message: "Return request reviewed successfully",
      data: result,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

// PATCH /api/returns/:returnId/pickup
export const confirmPickupController = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { companyId, userId } = getActor(req);
    const result = await confirmPickup(
      String(req.params.returnId),
      companyId,
      userId,
      req.body.items
    );

    return res.status(200).json({
      success: true,
      message: "Return pickup confirmed successfully",
      data: result,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

// PATCH /api/returns/:returnId/receive
export const receiveReturnController = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { companyId, userId } = getActor(req);
    const result = await receiveReturnItems(
      String(req.params.returnId),
      companyId,
      userId,
      req.body
    );

    return res.status(200).json({
      success: true,
      message: "Returned medicines received successfully",
      data: result,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

// PATCH /api/returns/:returnId/inspect
export const inspectReturnController = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { companyId, userId } = getActor(req);
    const result = await inspectReturnItems(
      String(req.params.returnId),
      companyId,
      userId,
      req.body
    );

    return res.status(200).json({
      success: true,
      message: "Return inspection completed successfully",
      data: result,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

// PATCH /api/returns/:returnId/resolve
export const resolveReturnController = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { companyId, userId } = getActor(req);
    const result = await resolveReturnRequest(
      String(String(req.params.returnId)),
      companyId,
      userId,
      req.body
    );

    return res.status(200).json({
      success: true,
      message: "Return resolution saved successfully",
      data: result,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

// PATCH /api/returns/:returnId/complete
export const completeReturnController = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { companyId, userId } = getActor(req);
    const result = await completeReturnRequest(
      String(String(req.params.returnId)),
      companyId,
      userId
    );

    return res.status(200).json({
      success: true,
      message: "Return completed successfully",
      data: result,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

// PATCH /api/returns/:returnId/cancel
export const cancelReturnController = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { companyId, userId } = getActor(req);
    const result = await cancelReturnRequest(
      String(String(req.params.returnId)),
      companyId,
      userId,
      req.body.remarks
    );

    return res.status(200).json({
      success: true,
      message: "Return cancelled successfully",
      data: result,
    });
  } catch (error) {
    return handleError(res, error);
  }
};
