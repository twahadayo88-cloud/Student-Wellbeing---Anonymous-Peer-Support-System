-- Manual migration. Do not run against production without an approved backup
-- and maintenance window. This migration is intentionally not invoked at startup.

ALTER TABLE reports
  MODIFY reporter_id INT NULL,
  DROP FOREIGN KEY reports_ibfk_1,
  DROP FOREIGN KEY reports_ibfk_2,
  ADD CONSTRAINT reports_ibfk_1
    FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE SET NULL,
  ADD CONSTRAINT reports_ibfk_2
    FOREIGN KEY (reported_id) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE chat_messages
  MODIFY sender_id INT NULL,
  MODIFY receiver_id INT NULL,
  DROP FOREIGN KEY chat_messages_ibfk_1,
  DROP FOREIGN KEY chat_messages_ibfk_2,
  ADD CONSTRAINT chat_messages_ibfk_1
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE SET NULL,
  ADD CONSTRAINT chat_messages_ibfk_2
    FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE moderation_queue
  MODIFY user_id INT NULL,
  DROP FOREIGN KEY moderation_queue_ibfk_1,
  ADD CONSTRAINT moderation_queue_ibfk_1
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL;
