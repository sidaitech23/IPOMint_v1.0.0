import { Router, type IRouter } from "express";
import healthRouter from "./health";
import iposRouter from "./ipos";
import authRouter from "./auth";
import adminRouter from "./admin";
import logoRouter from "./logo";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/ipos", iposRouter);
router.use(authRouter);
router.use(adminRouter);
router.use("/logo", logoRouter);
router.use("/logos", logoRouter);

export default router;
