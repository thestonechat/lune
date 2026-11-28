import { pgTable, index, foreignKey, check, uuid, text, jsonb, timestamp, integer, unique, uniqueIndex, bigint, boolean, smallint, numeric, primaryKey, pgEnum } from "drizzle-orm/pg-core"
import { bytea, solanaAddress, solanaSignature, tokenAmount } from "../columns"
import { sql } from "drizzle-orm"

export const addressSource = pgEnum("address_source", ['extension', 'manual', 'qr', 'merchant', 'contact_share', 'seed'])
export const agentRunStatus = pgEnum("agent_run_status", ['running', 'completed', 'awaiting_user', 'awaiting_approval', 'failed', 'interrupted'])
export const approvalKind = pgEnum("approval_kind", ['payment', 'add_contact_address', 'remove_contact_address', 'update_allowance', 'add_signer', 'remove_signer', 'swap', 'create_rule'])
export const approvalStatus = pgEnum("approval_status", ['pending', 'approved', 'rejected', 'expired', 'executed', 'failed'])
export const bookingStatus = pgEnum("booking_status", ['pending_payment', 'confirmed', 'cancelled', 'expired'])
export const contactKind = pgEnum("contact_kind", ['person', 'business', 'merchant'])
export const messageRole = pgEnum("message_role", ['system', 'user', 'assistant', 'tool'])
export const network = pgEnum("network", ['devnet', 'mainnet'])
export const onchainState = pgEnum("onchain_state", ['pending_add', 'active', 'pending_remove', 'removed', 'failed'])
export const paymentRequestStatus = pgEnum("payment_request_status", ['open', 'paid', 'expired', 'cancelled'])
export const requestSource = pgEnum("request_source", ['siri', 'chat', 'extension', 'web', 'merchant', 'system'])
export const ruleRunStatus = pgEnum("rule_run_status", ['ok', 'skipped', 'failed'])
export const ruleStatus = pgEnum("rule_status", ['pending_approval', 'active', 'paused', 'ended'])
export const sessionKind = pgEnum("session_kind", ['web', 'siri', 'extension'])
export const signerKind = pgEnum("signer_kind", ['owner_passkey', 'owner_device', 'ai_agent', 'recovery'])
export const slotStatus = pgEnum("slot_status", ['available', 'held', 'booked', 'closed'])
export const txDirection = pgEnum("tx_direction", ['outgoing', 'incoming', 'internal'])
export const txKind = pgEnum("tx_kind", ['transfer', 'merchant_payment', 'faucet_grant', 'account_create', 'signer_change', 'allowlist_change', 'allowance_change', 'swap'])
export const txSigner = pgEnum("tx_signer", ['ai_agent', 'owner', 'server', 'external'])
export const txStatus = pgEnum("tx_status", ['building', 'submitted', 'confirmed', 'finalized', 'failed', 'dropped'])
export const walletProgram = pgEnum("wallet_program", ['swig', 'squads'])
export const walletStatus = pgEnum("wallet_status", ['pending', 'active', 'closed'])
export const webauthnPurpose = pgEnum("webauthn_purpose", ['register', 'login', 'approve', 'add_device'])


export const automationRules = pgTable("automation_rules", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: uuid("user_id").notNull(),
	walletId: uuid("wallet_id").notNull(),
	name: text().notNull(),
	status: ruleStatus().default('pending_approval').notNull(),
	params: jsonb().notNull(),
	approvalId: uuid("approval_id"),
	nextRunAt: timestamp("next_run_at", { withTimezone: true, mode: 'string' }),
	lastRunAt: timestamp("last_run_at", { withTimezone: true, mode: 'string' }),
	runCount: integer("run_count").default(0).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("automation_rules_due_idx").using("btree", table.nextRunAt.asc().nullsLast().op("timestamptz_ops")).where(sql`(status = 'active'::rule_status)`),
	index("automation_rules_user_idx").using("btree", table.userId.asc().nullsLast().op("timestamptz_ops"), table.createdAt.desc().nullsFirst().op("timestamptz_ops")),
	foreignKey({
			columns: [table.approvalId],
			foreignColumns: [approvals.id],
			name: "automation_rules_approval_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [users.id],
			name: "automation_rules_user_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.walletId],
			foreignColumns: [wallets.id],
			name: "automation_rules_wallet_id_fkey"
		}).onDelete("cascade"),
	check("automation_rules_name_check", sql`(char_length(name) >= 1) AND (char_length(name) <= 80)`),
	check("automation_rules_run_count_check", sql`run_count >= 0`),
]);

export const automationRuns = pgTable("automation_runs", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	ruleId: uuid("rule_id").notNull(),
	userId: uuid("user_id").notNull(),
	periodKey: text("period_key").notNull(),
	status: ruleRunStatus().notNull(),
	summary: text().notNull(),
	transactionId: uuid("transaction_id"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("automation_runs_user_idx").using("btree", table.userId.asc().nullsLast().op("timestamptz_ops"), table.createdAt.desc().nullsFirst().op("timestamptz_ops")),
	foreignKey({
			columns: [table.ruleId],
			foreignColumns: [automationRules.id],
			name: "automation_runs_rule_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.transactionId],
			foreignColumns: [transactions.id],
			name: "automation_runs_transaction_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [users.id],
			name: "automation_runs_user_id_fkey"
		}).onDelete("cascade"),
	unique("automation_runs_rule_id_period_key_key").on(table.ruleId, table.periodKey),
]);

export const agentAudio = pgTable("agent_audio", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: uuid("user_id").notNull(),
	mimeType: text("mime_type").notNull(),
	durationMs: integer("duration_ms").notNull(),
	bytes: bytea("bytes").notNull(),
	transcript: text().notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.userId],
			foreignColumns: [users.id],
			name: "agent_audio_user_id_fkey"
		}).onDelete("cascade"),
	check("agent_audio_bytes_check", sql`octet_length(bytes) <= 2097152`),
	check("agent_audio_duration_ms_check", sql`duration_ms >= 0`),
]);

export const users = pgTable("users", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	displayName: text("display_name").notNull(),
	handle: text(),
	phoneE164: text("phone_e164"),
	phoneVerifiedAt: timestamp("phone_verified_at", { withTimezone: true, mode: 'string' }),
	email: text(),
	locale: text().default('en').notNull(),
	timezone: text().default('Asia/Tbilisi').notNull(),
	onboardedAt: timestamp("onboarded_at", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	uniqueIndex("users_email_lower").using("btree", sql`lower(email)`),
	unique("users_handle_key").on(table.handle),
	unique("users_phone_e164_key").on(table.phoneE164),
	check("users_display_name_check", sql`(length(display_name) >= 1) AND (length(display_name) <= 64)`),
	check("users_handle_check", sql`handle ~ '^[a-z0-9_]{3,24}$'::text`),
	check("users_locale_check", sql`locale = ANY (ARRAY['en'::text, 'ka'::text])`),
	check("users_phone_e164_check", sql`phone_e164 ~ '^\+[1-9][0-9]{6,14}$'::text`),
]);

export const passkeys = pgTable("passkeys", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: uuid("user_id").notNull(),
	credentialId: text("credential_id").notNull(),
	publicKeyCose: bytea("public_key_cose").notNull(),
	publicKeyP256: bytea("public_key_p256").notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	signCount: bigint("sign_count", { mode: "number" }).default(0).notNull(),
	transports: text().array().default([""]).notNull(),
	aaguid: uuid(),
	backedUp: boolean("backed_up").default(false).notNull(),
	deviceName: text("device_name"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	lastUsedAt: timestamp("last_used_at", { withTimezone: true, mode: 'string' }),
	revokedAt: timestamp("revoked_at", { withTimezone: true, mode: 'string' }),
}, (table) => [
	index("passkeys_user_idx").using("btree", table.userId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [users.id],
			name: "passkeys_user_id_fkey"
		}).onDelete("cascade"),
	unique("passkeys_credential_id_key").on(table.credentialId),
	check("passkeys_public_key_p256_check", sql`length(public_key_p256) = 33`),
]);

export const webauthnChallenges = pgTable("webauthn_challenges", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: uuid("user_id"),
	purpose: webauthnPurpose().notNull(),
	challenge: text().notNull(),
	approvalId: uuid("approval_id"),
	expiresAt: timestamp("expires_at", { withTimezone: true, mode: 'string' }).default(sql`(now() + '00:05:00'::interval)`).notNull(),
	usedAt: timestamp("used_at", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("webauthn_challenges_user_idx").using("btree", table.userId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.approvalId],
			foreignColumns: [approvals.id],
			name: "webauthn_challenges_approval_fk"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [users.id],
			name: "webauthn_challenges_user_id_fkey"
		}).onDelete("cascade"),
	unique("webauthn_challenges_challenge_key").on(table.challenge),
]);

export const sessions = pgTable("sessions", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: uuid("user_id").notNull(),
	kind: sessionKind().notNull(),
	tokenHash: bytea("token_hash").notNull(),
	label: text(),
	userAgent: text("user_agent"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	lastUsedAt: timestamp("last_used_at", { withTimezone: true, mode: 'string' }),
	expiresAt: timestamp("expires_at", { withTimezone: true, mode: 'string' }),
	revokedAt: timestamp("revoked_at", { withTimezone: true, mode: 'string' }),
}, (table) => [
	index("sessions_user_idx").using("btree", table.userId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [users.id],
			name: "sessions_user_id_fkey"
		}).onDelete("cascade"),
	unique("sessions_token_hash_key").on(table.tokenHash),
	check("sessions_token_hash_check", sql`length(token_hash) = 32`),
]);

export const pushSubscriptions = pgTable("push_subscriptions", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: uuid("user_id").notNull(),
	endpoint: text().notNull(),
	p256Dh: text().notNull(),
	auth: text().notNull(),
	userAgent: text("user_agent"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	lastSuccessAt: timestamp("last_success_at", { withTimezone: true, mode: 'string' }),
	failureCount: integer("failure_count").default(0).notNull(),
}, (table) => [
	index("push_subscriptions_user_idx").using("btree", table.userId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [users.id],
			name: "push_subscriptions_user_id_fkey"
		}).onDelete("cascade"),
	unique("push_subscriptions_endpoint_key").on(table.endpoint),
]);

export const pairingCodes = pgTable("pairing_codes", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: uuid("user_id"),
	kind: sessionKind().notNull(),
	codeHash: bytea("code_hash").notNull(),
	expiresAt: timestamp("expires_at", { withTimezone: true, mode: 'string' }).default(sql`(now() + '00:10:00'::interval)`).notNull(),
	consumedAt: timestamp("consumed_at", { withTimezone: true, mode: 'string' }),
	sessionId: uuid("session_id"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	claimedAt: timestamp("claimed_at", { withTimezone: true, mode: 'string' }),
	claimTokenHash: bytea("claim_token_hash"),
	signerId: uuid("signer_id"),
	approvalId: uuid("approval_id"),
	device: jsonb(),
	rejectedAt: timestamp("rejected_at", { withTimezone: true, mode: 'string' }),
	cancelledAt: timestamp("cancelled_at", { withTimezone: true, mode: 'string' }),
}, (table) => [
	uniqueIndex("pairing_codes_live_code").using("btree", table.codeHash.asc().nullsLast().op("bytea_ops")).where(sql`(consumed_at IS NULL)`),
	index("pairing_codes_user_idx").using("btree", table.userId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.approvalId],
			foreignColumns: [approvals.id],
			name: "pairing_codes_approval_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.sessionId],
			foreignColumns: [sessions.id],
			name: "pairing_codes_session_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.signerId],
			foreignColumns: [walletSigners.id],
			name: "pairing_codes_signer_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [users.id],
			name: "pairing_codes_user_id_fkey"
		}).onDelete("cascade"),
	unique("pairing_codes_claim_token_hash_key").on(table.claimTokenHash),
	check("pairing_codes_cancelled_check", sql`(cancelled_at IS NULL) OR (device IS NOT NULL)`),
	check("pairing_codes_claim_token_hash_check", sql`length(claim_token_hash) = 32`),
	check("pairing_codes_claimed_check", sql`(claimed_at IS NULL) OR ((user_id IS NOT NULL) AND (claim_token_hash IS NOT NULL))`),
	check("pairing_codes_code_hash_check", sql`length(code_hash) = 32`),
	check("pairing_codes_origin_check", sql`(user_id IS NOT NULL) OR ((device IS NOT NULL) AND (claim_token_hash IS NOT NULL))`),
	check("pairing_codes_rejected_check", sql`(rejected_at IS NULL) OR (claimed_at IS NULL)`),
]);

export const wallets = pgTable("wallets", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: uuid("user_id").notNull(),
	network: network().notNull(),
	program: walletProgram().notNull(),
	accountAddress: solanaAddress("account_address").notNull(),
	vaultAddress: solanaAddress("vault_address").notNull(),
	status: walletStatus().default('pending').notNull(),
	createTxSig: solanaSignature("create_tx_sig"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	activatedAt: timestamp("activated_at", { withTimezone: true, mode: 'string' }),
}, (table) => [
	uniqueIndex("wallets_one_live_per_user_network").using("btree", table.userId.asc().nullsLast().op("uuid_ops"), table.network.asc().nullsLast().op("enum_ops")).where(sql`(status <> 'closed'::wallet_status)`),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [users.id],
			name: "wallets_user_id_fkey"
		}).onDelete("cascade"),
	unique("wallets_id_user_id_key").on(table.id, table.userId),
	unique("wallets_network_account_address_key").on(table.network, table.accountAddress),
	unique("wallets_network_vault_address_key").on(table.network, table.vaultAddress),
	check("wallets_check", sql`(status <> 'active'::wallet_status) OR (create_tx_sig IS NOT NULL)`),
]);

export const allowances = pgTable("allowances", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	walletId: uuid("wallet_id").notNull(),
	signerId: uuid("signer_id").notNull(),
	tokenId: uuid("token_id").notNull(),
	periodLimit: tokenAmount("period_limit").notNull(),
	periodSeconds: integer("period_seconds").default(86400).notNull(),
	perTxLimit: tokenAmount("per_tx_limit"),
	allowlistOnly: boolean("allowlist_only").default(true).notNull(),
	onchainAddress: solanaAddress("onchain_address"),
	state: onchainState().default('pending_add').notNull(),
	txSig: solanaSignature("tx_sig"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	uniqueIndex("allowances_one_active").using("btree", table.signerId.asc().nullsLast().op("uuid_ops"), table.tokenId.asc().nullsLast().op("uuid_ops")).where(sql`(state = ANY (ARRAY['active'::onchain_state, 'pending_remove'::onchain_state]))`),
	uniqueIndex("allowances_one_pending").using("btree", table.signerId.asc().nullsLast().op("uuid_ops"), table.tokenId.asc().nullsLast().op("uuid_ops")).where(sql`(state = 'pending_add'::onchain_state)`),
	index("allowances_wallet_idx").using("btree", table.walletId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.walletId, table.signerId],
			foreignColumns: [walletSigners.id, walletSigners.walletId],
			name: "allowances_signer_id_wallet_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.tokenId],
			foreignColumns: [tokens.id],
			name: "allowances_token_id_fkey"
		}),
	foreignKey({
			columns: [table.walletId],
			foreignColumns: [wallets.id],
			name: "allowances_wallet_id_fkey"
		}).onDelete("cascade"),
	check("allowances_check", sql`(per_tx_limit IS NULL) OR ((per_tx_limit)::numeric <= (period_limit)::numeric)`),
	check("allowances_period_seconds_check", sql`period_seconds > 0`),
]);

export const merchants = pgTable("merchants", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	slug: text().notNull(),
	name: text().notNull(),
	category: text().default('restaurant').notNull(),
	description: text(),
	addressLine: text("address_line"),
	network: network().notNull(),
	walletAddress: solanaAddress("wallet_address").notNull(),
	isDemo: boolean("is_demo").default(true).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	unique("merchants_slug_key").on(table.slug),
	check("merchants_slug_check", sql`slug ~ '^[a-z0-9-]{2,48}$'::text`),
]);

export const merchantSlots = pgTable("merchant_slots", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	merchantId: uuid("merchant_id").notNull(),
	startsAt: timestamp("starts_at", { withTimezone: true, mode: 'string' }).notNull(),
	tableLabel: text("table_label").default('T1').notNull(),
	maxParty: smallint("max_party").notNull(),
	tokenId: uuid("token_id").notNull(),
	depositAmount: tokenAmount("deposit_amount").notNull(),
	status: slotStatus().default('available').notNull(),
	heldUntil: timestamp("held_until", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("merchant_slots_lookup_idx").using("btree", table.merchantId.asc().nullsLast().op("timestamptz_ops"), table.startsAt.asc().nullsLast().op("timestamptz_ops")).where(sql`(status = 'available'::slot_status)`),
	foreignKey({
			columns: [table.merchantId],
			foreignColumns: [merchants.id],
			name: "merchant_slots_merchant_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.tokenId],
			foreignColumns: [tokens.id],
			name: "merchant_slots_token_id_fkey"
		}),
	unique("merchant_slots_id_merchant_id_key").on(table.id, table.merchantId),
	unique("merchant_slots_merchant_id_starts_at_table_label_key").on(table.merchantId, table.startsAt, table.tableLabel),
	check("merchant_slots_check", sql`(status <> 'held'::slot_status) OR (held_until IS NOT NULL)`),
	check("merchant_slots_max_party_check", sql`max_party > 0`),
]);

export const contacts = pgTable("contacts", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: uuid("user_id").notNull(),
	kind: contactKind().default('person').notNull(),
	name: text().notNull(),
	aliases: text().array().default([""]).notNull(),
	notes: text(),
	phoneE164: text("phone_e164"),
	linkedUserId: uuid("linked_user_id"),
	merchantId: uuid("merchant_id"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	deletedAt: timestamp("deleted_at", { withTimezone: true, mode: 'string' }),
}, (table) => [
	index("contacts_user_idx").using("btree", table.userId.asc().nullsLast().op("uuid_ops")).where(sql`(deleted_at IS NULL)`),
	foreignKey({
			columns: [table.linkedUserId],
			foreignColumns: [users.id],
			name: "contacts_linked_user_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.merchantId],
			foreignColumns: [merchants.id],
			name: "contacts_merchant_id_fkey"
		}),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [users.id],
			name: "contacts_user_id_fkey"
		}).onDelete("cascade"),
	unique("contacts_id_user_id_key").on(table.id, table.userId),
	check("contacts_check", sql`(kind <> 'merchant'::contact_kind) OR (merchant_id IS NOT NULL)`),
	check("contacts_name_check", sql`(length(name) >= 1) AND (length(name) <= 64)`),
	check("contacts_phone_e164_check", sql`phone_e164 ~ '^\+[1-9][0-9]{6,14}$'::text`),
]);

export const conversations = pgTable("conversations", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: uuid("user_id").notNull(),
	channel: requestSource().notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	lastActiveAt: timestamp("last_active_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	main: boolean().default(false).notNull(),
	summary: text(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	compactedThrough: bigint("compacted_through", { mode: "number" }).default(0).notNull(),
}, (table) => [
	uniqueIndex("conversations_main_key").using("btree", table.userId.asc().nullsLast().op("uuid_ops")).where(sql`main`),
	index("conversations_recent_idx").using("btree", table.userId.asc().nullsLast().op("uuid_ops"), table.channel.asc().nullsLast().op("uuid_ops"), table.lastActiveAt.desc().nullsFirst().op("timestamptz_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [users.id],
			name: "conversations_user_id_fkey"
		}).onDelete("cascade"),
	unique("conversations_id_user_id_key").on(table.id, table.userId),
	check("conversations_channel_check", sql`channel = ANY (ARRAY['siri'::request_source, 'chat'::request_source, 'extension'::request_source])`),
]);

export const walletSigners = pgTable("wallet_signers", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	walletId: uuid("wallet_id").notNull(),
	kind: signerKind().notNull(),
	publicKey: text("public_key").notNull(),
	passkeyId: uuid("passkey_id"),
	secretCiphertext: bytea("secret_ciphertext"),
	roleIndex: integer("role_index"),
	state: onchainState().default('pending_add').notNull(),
	addTxSig: solanaSignature("add_tx_sig"),
	removeTxSig: solanaSignature("remove_tx_sig"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	label: text(),
}, (table) => [
	uniqueIndex("wallet_signers_one_active_ai").using("btree", table.walletId.asc().nullsLast().op("uuid_ops")).where(sql`((kind = 'ai_agent'::signer_kind) AND (state = ANY (ARRAY['active'::onchain_state, 'pending_remove'::onchain_state])))`),
	uniqueIndex("wallet_signers_one_pending_ai").using("btree", table.walletId.asc().nullsLast().op("uuid_ops")).where(sql`((kind = 'ai_agent'::signer_kind) AND (state = 'pending_add'::onchain_state))`),
	foreignKey({
			columns: [table.passkeyId],
			foreignColumns: [passkeys.id],
			name: "wallet_signers_passkey_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.walletId],
			foreignColumns: [wallets.id],
			name: "wallet_signers_wallet_id_fkey"
		}).onDelete("cascade"),
	unique("wallet_signers_id_wallet_id_key").on(table.id, table.walletId),
	unique("wallet_signers_wallet_id_public_key_key").on(table.walletId, table.publicKey),
	unique("wallet_signers_wallet_id_passkey_id_key").on(table.walletId, table.passkeyId),
	check("wallet_signers_check", sql`(kind = 'ai_agent'::signer_kind) = (secret_ciphertext IS NOT NULL)`),
	check("wallet_signers_check1", sql`(kind <> 'owner_passkey'::signer_kind) OR (passkey_id IS NOT NULL)`),
]);

export const tokens = pgTable("tokens", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	network: network().notNull(),
	mint: solanaAddress("mint").notNull(),
	symbol: text().notNull(),
	name: text().notNull(),
	decimals: smallint().notNull(),
	isDefault: boolean("is_default").default(false).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	priceMint: solanaAddress("price_mint"),
	iconUrl: text("icon_url"),
}, (table) => [
	uniqueIndex("tokens_one_default_per_network").using("btree", table.network.asc().nullsLast().op("enum_ops")).where(sql`is_default`),
	unique("tokens_network_mint_key").on(table.network, table.mint),
	check("tokens_decimals_check", sql`(decimals >= 0) AND (decimals <= 18)`),
]);

export const paymentRequests = pgTable("payment_requests", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	network: network().notNull(),
	reference: solanaAddress("reference").notNull(),
	recipientAddress: solanaAddress("recipient_address").notNull(),
	tokenId: uuid("token_id").notNull(),
	amount: tokenAmount("amount").notNull(),
	label: text().notNull(),
	message: text(),
	memo: text(),
	requesterMerchantId: uuid("requester_merchant_id"),
	requesterUserId: uuid("requester_user_id"),
	payerUserId: uuid("payer_user_id"),
	status: paymentRequestStatus().default('open').notNull(),
	expiresAt: timestamp("expires_at", { withTimezone: true, mode: 'string' }),
	paidTxSig: solanaSignature("paid_tx_sig"),
	paidAt: timestamp("paid_at", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("payment_requests_open_idx").using("btree", table.createdAt.desc().nullsFirst().op("timestamptz_ops")).where(sql`(status = 'open'::payment_request_status)`),
	foreignKey({
			columns: [table.payerUserId],
			foreignColumns: [users.id],
			name: "payment_requests_payer_user_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.requesterMerchantId],
			foreignColumns: [merchants.id],
			name: "payment_requests_requester_merchant_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.requesterUserId],
			foreignColumns: [users.id],
			name: "payment_requests_requester_user_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.tokenId],
			foreignColumns: [tokens.id],
			name: "payment_requests_token_id_fkey"
		}),
	unique("payment_requests_reference_key").on(table.reference),
	check("payment_requests_amount_check", sql`(amount)::numeric > (0)::numeric`),
	check("payment_requests_check", sql`num_nonnulls(requester_merchant_id, requester_user_id) = 1`),
	check("payment_requests_check1", sql`(status = 'paid'::payment_request_status) = (paid_tx_sig IS NOT NULL)`),
]);

export const bookings = pgTable("bookings", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	merchantId: uuid("merchant_id").notNull(),
	slotId: uuid("slot_id").notNull(),
	userId: uuid("user_id"),
	guestName: text("guest_name").notNull(),
	partySize: smallint("party_size").notNull(),
	status: bookingStatus().default('pending_payment').notNull(),
	paymentRequestId: uuid("payment_request_id"),
	agentRunId: uuid("agent_run_id"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	uniqueIndex("bookings_one_live_per_slot").using("btree", table.slotId.asc().nullsLast().op("uuid_ops")).where(sql`(status = ANY (ARRAY['pending_payment'::booking_status, 'confirmed'::booking_status]))`),
	index("bookings_user_idx").using("btree", table.userId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.agentRunId],
			foreignColumns: [agentRuns.id],
			name: "bookings_agent_run_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.merchantId],
			foreignColumns: [merchants.id],
			name: "bookings_merchant_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.paymentRequestId],
			foreignColumns: [paymentRequests.id],
			name: "bookings_payment_request_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.merchantId, table.slotId],
			foreignColumns: [merchantSlots.id, merchantSlots.merchantId],
			name: "bookings_slot_id_merchant_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [users.id],
			name: "bookings_user_id_fkey"
		}).onDelete("set null"),
	unique("bookings_payment_request_id_key").on(table.paymentRequestId),
	check("bookings_party_size_check", sql`party_size > 0`),
]);

export const agentRuns = pgTable("agent_runs", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	conversationId: uuid("conversation_id").notNull(),
	userId: uuid("user_id").notNull(),
	clientRequestId: text("client_request_id"),
	inputText: text("input_text").notNull(),
	outputText: text("output_text"),
	status: agentRunStatus().default('running').notNull(),
	model: text().notNull(),
	provider: text(),
	promptTokens: integer("prompt_tokens"),
	completionTokens: integer("completion_tokens"),
	costUsd: numeric("cost_usd", { precision: 12, scale:  6 }),
	latencyMs: integer("latency_ms"),
	injectionSuspected: boolean("injection_suspected").default(false).notNull(),
	error: text(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	completedAt: timestamp("completed_at", { withTimezone: true, mode: 'string' }),
	driverId: uuid("driver_id"),
	heartbeatAt: timestamp("heartbeat_at", { withTimezone: true, mode: 'string' }),
	interruptRequestedAt: timestamp("interrupt_requested_at", { withTimezone: true, mode: 'string' }),
}, (table) => [
	index("agent_runs_conversation_idx").using("btree", table.conversationId.asc().nullsLast().op("uuid_ops"), table.createdAt.asc().nullsLast().op("uuid_ops")),
	uniqueIndex("agent_runs_one_running").using("btree", table.conversationId.asc().nullsLast().op("uuid_ops")).where(sql`(status = 'running'::agent_run_status)`),
	index("agent_runs_user_idx").using("btree", table.userId.asc().nullsLast().op("uuid_ops"), table.createdAt.desc().nullsFirst().op("timestamptz_ops")),
	foreignKey({
			columns: [table.conversationId, table.userId],
			foreignColumns: [conversations.id, conversations.userId],
			name: "agent_runs_conversation_id_user_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [users.id],
			name: "agent_runs_user_id_fkey"
		}).onDelete("cascade"),
	unique("agent_runs_id_conversation_id_key").on(table.id, table.conversationId),
	unique("agent_runs_user_id_client_request_id_key").on(table.userId, table.clientRequestId),
]);

export const agentMessages = pgTable("agent_messages", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity({ name: "agent_messages_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	runId: uuid("run_id").notNull(),
	conversationId: uuid("conversation_id").notNull(),
	role: messageRole().notNull(),
	content: jsonb().notNull(),
	toolName: text("tool_name"),
	toolCallId: text("tool_call_id"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	eventSeq: bigint("event_seq", { mode: "number" }),
}, (table) => [
	index("agent_messages_conversation_idx").using("btree", table.conversationId.asc().nullsLast().op("int8_ops"), table.id.asc().nullsLast().op("uuid_ops")),
	uniqueIndex("agent_messages_event_seq_key").using("btree", table.conversationId.asc().nullsLast().op("uuid_ops"), table.eventSeq.asc().nullsLast().op("int8_ops")).where(sql`(event_seq IS NOT NULL)`),
	index("agent_messages_run_idx").using("btree", table.runId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.runId, table.conversationId],
			foreignColumns: [agentRuns.id, agentRuns.conversationId],
			name: "agent_messages_run_id_conversation_id_fkey"
		}).onDelete("cascade"),
	check("agent_messages_check", sql`(role = 'tool'::message_role) = (tool_call_id IS NOT NULL)`),
]);

export const contactAddresses = pgTable("contact_addresses", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	contactId: uuid("contact_id").notNull(),
	userId: uuid("user_id").notNull(),
	network: network().notNull(),
	address: solanaAddress("address").notNull(),
	label: text(),
	source: addressSource().notNull(),
	sourceUrl: text("source_url"),
	sourceContext: text("source_context"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	state: onchainState().default('pending_add').notNull(),
	confirmedBySignerId: uuid("confirmed_by_signer_id"),
}, (table) => [
	index("contact_addresses_contact_idx").using("btree", table.contactId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.confirmedBySignerId],
			foreignColumns: [walletSigners.id],
			name: "contact_addresses_confirmed_by_signer_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.contactId, table.userId],
			foreignColumns: [contacts.id, contacts.userId],
			name: "contact_addresses_contact_id_user_id_fkey"
		}).onDelete("cascade"),
	unique("contact_addresses_user_id_network_address_key").on(table.userId, table.network, table.address),
]);

export const transactions = pgTable("transactions", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: uuid("user_id").notNull(),
	walletId: uuid("wallet_id").notNull(),
	kind: txKind().notNull(),
	direction: txDirection().notNull(),
	status: txStatus().default('building').notNull(),
	signer: txSigner().notNull(),
	signature: solanaSignature("signature"),
	idempotencyKey: text("idempotency_key"),
	tokenId: uuid("token_id"),
	amount: tokenAmount("amount"),
	counterpartyAddress: solanaAddress("counterparty_address"),
	contactId: uuid("contact_id"),
	memo: text(),
	approvalId: uuid("approval_id"),
	agentRunId: uuid("agent_run_id"),
	paymentRequestId: uuid("payment_request_id"),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	feeLamports: bigint("fee_lamports", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	slot: bigint({ mode: "number" }),
	blockTime: timestamp("block_time", { withTimezone: true, mode: 'string' }),
	errorCode: text("error_code"),
	errorMessage: text("error_message"),
	submittedAt: timestamp("submitted_at", { withTimezone: true, mode: 'string' }),
	confirmedAt: timestamp("confirmed_at", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	boughtTokenId: uuid("bought_token_id"),
	boughtAmount: tokenAmount("bought_amount"),
	feeAmount: tokenAmount("fee_amount"),
}, (table) => [
	index("transactions_counterparty_idx").using("btree", table.userId.asc().nullsLast().op("text_ops"), table.counterpartyAddress.asc().nullsLast().op("uuid_ops")),
	index("transactions_pending_idx").using("btree", table.status.asc().nullsLast().op("enum_ops")).where(sql`(status = ANY (ARRAY['building'::tx_status, 'submitted'::tx_status]))`),
	index("transactions_signature_idx").using("btree", table.signature.asc().nullsLast().op("text_ops")),
	index("transactions_user_idx").using("btree", table.userId.asc().nullsLast().op("timestamptz_ops"), table.createdAt.desc().nullsFirst().op("timestamptz_ops")),
	index("transactions_wallet_idx").using("btree", table.walletId.asc().nullsLast().op("uuid_ops"), table.createdAt.desc().nullsFirst().op("timestamptz_ops")),
	foreignKey({
			columns: [table.agentRunId],
			foreignColumns: [agentRuns.id],
			name: "transactions_agent_run_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.approvalId],
			foreignColumns: [approvals.id],
			name: "transactions_approval_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.boughtTokenId],
			foreignColumns: [tokens.id],
			name: "transactions_bought_token_id_fkey"
		}),
	foreignKey({
			columns: [table.userId, table.contactId],
			foreignColumns: [contacts.id, contacts.userId],
			name: "transactions_contact_id_user_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.paymentRequestId],
			foreignColumns: [paymentRequests.id],
			name: "transactions_payment_request_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.tokenId],
			foreignColumns: [tokens.id],
			name: "transactions_token_id_fkey"
		}),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [users.id],
			name: "transactions_user_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.userId, table.walletId],
			foreignColumns: [wallets.id, wallets.userId],
			name: "transactions_wallet_id_user_id_fkey"
		}).onDelete("cascade"),
	unique("transactions_user_id_idempotency_key_key").on(table.userId, table.idempotencyKey),
	unique("transactions_wallet_id_signature_key").on(table.walletId, table.signature),
	check("transactions_bought_amount_check", sql`(bought_amount)::numeric > (0)::numeric`),
	check("transactions_check", sql`(token_id IS NULL) = (amount IS NULL)`),
	check("transactions_check1", sql`(status = ANY (ARRAY['building'::tx_status, 'failed'::tx_status, 'dropped'::tx_status])) OR (signature IS NOT NULL)`),
	check("transactions_check2", sql`(kind <> ALL (ARRAY['transfer'::tx_kind, 'merchant_payment'::tx_kind, 'faucet_grant'::tx_kind])) OR ((amount IS NOT NULL) AND (counterparty_address IS NOT NULL))`),
	check("transactions_check3", sql`(bought_token_id IS NULL) = (bought_amount IS NULL)`),
	check("transactions_check4", sql`(bought_token_id IS NULL) OR (kind = 'swap'::tx_kind)`),
	check("transactions_check5", sql`(fee_amount IS NULL) OR (kind = 'swap'::tx_kind)`),
	check("transactions_fee_amount_check", sql`(fee_amount)::numeric >= (0)::numeric`),
]);

export const approvals = pgTable("approvals", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: uuid("user_id").notNull(),
	walletId: uuid("wallet_id").notNull(),
	kind: approvalKind().notNull(),
	status: approvalStatus().default('pending').notNull(),
	payload: jsonb().notNull(),
	reason: text(),
	requestedVia: requestSource("requested_via").notNull(),
	agentRunId: uuid("agent_run_id"),
	expiresAt: timestamp("expires_at", { withTimezone: true, mode: 'string' }).default(sql`(now() + '00:15:00'::interval)`).notNull(),
	decidedAt: timestamp("decided_at", { withTimezone: true, mode: 'string' }),
	error: text(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	ownerChallenge: jsonb("owner_challenge"),
	decidedBySignerId: uuid("decided_by_signer_id"),
	simulation: jsonb(),
	requestKey: text("request_key"),
}, (table) => [
	index("approvals_pending_idx").using("btree", table.userId.asc().nullsLast().op("uuid_ops"), table.createdAt.desc().nullsFirst().op("timestamptz_ops")).where(sql`(status = 'pending'::approval_status)`),
	uniqueIndex("approvals_request_key").using("btree", table.userId.asc().nullsLast().op("uuid_ops"), table.requestKey.asc().nullsLast().op("uuid_ops")).where(sql`(request_key IS NOT NULL)`),
	index("approvals_user_idx").using("btree", table.userId.asc().nullsLast().op("uuid_ops"), table.createdAt.desc().nullsFirst().op("timestamptz_ops")),
	foreignKey({
			columns: [table.agentRunId],
			foreignColumns: [agentRuns.id],
			name: "approvals_agent_run_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.decidedBySignerId],
			foreignColumns: [walletSigners.id],
			name: "approvals_decided_by_signer_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [users.id],
			name: "approvals_user_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.userId, table.walletId],
			foreignColumns: [wallets.id, wallets.userId],
			name: "approvals_wallet_id_user_id_fkey"
		}).onDelete("cascade"),
	check("approvals_check", sql`((status = 'pending'::approval_status) = (decided_at IS NULL)) OR (status = 'expired'::approval_status)`),
]);

export const events = pgTable("events", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity({ name: "events_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	userId: uuid("user_id"),
	type: text().notNull(),
	payload: jsonb().default({}).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("events_type_idx").using("btree", table.type.asc().nullsLast().op("text_ops"), table.createdAt.desc().nullsFirst().op("text_ops")),
	index("events_user_idx").using("btree", table.userId.asc().nullsLast().op("timestamptz_ops"), table.createdAt.desc().nullsFirst().op("timestamptz_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [users.id],
			name: "events_user_id_fkey"
		}).onDelete("set null"),
	check("events_type_check", sql`type ~ '^[a-z_]+(\.[a-z_]+)+$'::text`),
]);

export const rateLimits = pgTable("rate_limits", {
	key: text().notNull(),
	windowStart: timestamp("window_start", { withTimezone: true, mode: 'string' }).notNull(),
	count: integer().default(1).notNull(),
}, (table) => [
	primaryKey({ columns: [table.key, table.windowStart], name: "rate_limits_pkey"}),
	check("rate_limits_count_check", sql`count > 0`),
]);

export const agentEvents = pgTable("agent_events", {
	conversationId: uuid("conversation_id").notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	seq: bigint({ mode: "number" }).notNull(),
	runId: uuid("run_id"),
	type: text().notNull(),
	payload: jsonb().notNull(),
	clientRequestId: text("client_request_id"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	uniqueIndex("agent_events_client_request_key").using("btree", table.conversationId.asc().nullsLast().op("text_ops"), table.clientRequestId.asc().nullsLast().op("text_ops")).where(sql`(client_request_id IS NOT NULL)`),
	foreignKey({
			columns: [table.conversationId],
			foreignColumns: [conversations.id],
			name: "agent_events_conversation_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.runId],
			foreignColumns: [agentRuns.id],
			name: "agent_events_run_id_fkey"
		}).onDelete("cascade"),
	primaryKey({ columns: [table.conversationId, table.seq], name: "agent_events_pkey"}),
	check("agent_events_seq_check", sql`seq > 0`),
]);
