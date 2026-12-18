-- AutoPayRadar Row-Level Security (RLS) policies for user-owned tables
-- Requires setting `SET LOCAL app.current_user_id = '<user-uuid>'` per request transaction.

ALTER TABLE "LinkedAccount" ENABLE ROW LEVEL SECURITY;
CREATE POLICY linked_account_isolation ON "LinkedAccount"
  USING ("userId" = current_setting('app.current_user_id', true));

ALTER TABLE "AutopayItem" ENABLE ROW LEVEL SECURITY;
CREATE POLICY autopay_item_isolation ON "AutopayItem"
  USING ("userId" = current_setting('app.current_user_id', true));

ALTER TABLE "ReminderRule" ENABLE ROW LEVEL SECURITY;
CREATE POLICY reminder_rule_isolation ON "ReminderRule"
  USING ("userId" = current_setting('app.current_user_id', true));

ALTER TABLE "ReminderInstance" ENABLE ROW LEVEL SECURITY;
CREATE POLICY reminder_instance_isolation ON "ReminderInstance"
  USING ("userId" = current_setting('app.current_user_id', true));

ALTER TABLE "ConsentLedger" ENABLE ROW LEVEL SECURITY;
CREATE POLICY consent_ledger_isolation ON "ConsentLedger"
  USING ("userId" = current_setting('app.current_user_id', true));

ALTER TABLE "DataRequest" ENABLE ROW LEVEL SECURITY;
CREATE POLICY data_request_isolation ON "DataRequest"
  USING ("userId" = current_setting('app.current_user_id', true));
