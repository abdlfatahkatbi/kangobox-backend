ALTER TABLE "OrderStageLog"
ADD COLUMN "previousStage" "ExecutionStage",
ADD COLUMN "reason" VARCHAR(500);
