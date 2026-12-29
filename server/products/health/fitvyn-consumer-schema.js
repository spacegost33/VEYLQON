export const fitvynConsumerSchema=[
 `CREATE TABLE IF NOT EXISTS nh_fitvyn_preferences(owner TEXT PRIMARY KEY REFERENCES nx2_users(id) ON DELETE CASCADE,settings TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 0,updated TEXT NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS nh_fitvyn_dm_pins(owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,peer TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,updated TEXT NOT NULL,PRIMARY KEY(owner,peer))`,
 `CREATE TABLE IF NOT EXISTS nh_fitvyn_training_changes(owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,plan_id TEXT NOT NULL,day TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('planned','skipped','rescheduled')),new_day TEXT,updated TEXT NOT NULL,PRIMARY KEY(owner,plan_id,day))`,
 `CREATE TABLE IF NOT EXISTS nh_fitvyn_message_keys(sender TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,client_id TEXT NOT NULL,message_id TEXT NOT NULL,recipient TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,PRIMARY KEY(sender,client_id))`
];
