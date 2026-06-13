import { Router, type IRouter } from "express";
import healthRouter from "./health";
import iposRouter from "./ipos";

const router: IRouter = Router();

router.use(healthRouter);
router.use(iposRouter);

export default router;
