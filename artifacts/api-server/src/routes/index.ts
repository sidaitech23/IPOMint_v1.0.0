import { Router, type IRouter } from "express";
import healthRouter from "./health";
import iposRouter from "./ipos";
import authRouter from "./auth";
import adminRouter from "./admin";

const router: IRouter = Router();

router.use(healthRouter);
router.use(iposRouter);
router.use(authRouter);
router.use(adminRouter);

export default router;
