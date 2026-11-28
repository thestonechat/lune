import { relations } from "drizzle-orm/relations";
import { approvals, automationRules, users, wallets, automationRuns, transactions, agentAudio, passkeys, webauthnChallenges, sessions, pushSubscriptions, pairingCodes, walletSigners, allowances, tokens, merchants, merchantSlots, contacts, conversations, paymentRequests, agentRuns, bookings, agentMessages, contactAddresses, events, agentEvents } from "./schema";

export const automationRulesRelations = relations(automationRules, ({one, many}) => ({
	approval: one(approvals, {
		fields: [automationRules.approvalId],
		references: [approvals.id]
	}),
	user: one(users, {
		fields: [automationRules.userId],
		references: [users.id]
	}),
	wallet: one(wallets, {
		fields: [automationRules.walletId],
		references: [wallets.id]
	}),
	automationRuns: many(automationRuns),
}));

export const approvalsRelations = relations(approvals, ({one, many}) => ({
	automationRules: many(automationRules),
	webauthnChallenges: many(webauthnChallenges),
	pairingCodes: many(pairingCodes),
	transactions: many(transactions),
	agentRun: one(agentRuns, {
		fields: [approvals.agentRunId],
		references: [agentRuns.id]
	}),
	walletSigner: one(walletSigners, {
		fields: [approvals.decidedBySignerId],
		references: [walletSigners.id]
	}),
	user: one(users, {
		fields: [approvals.userId],
		references: [users.id]
	}),
	wallet: one(wallets, {
		fields: [approvals.userId],
		references: [wallets.id]
	}),
}));

export const usersRelations = relations(users, ({many}) => ({
	automationRules: many(automationRules),
	automationRuns: many(automationRuns),
	agentAudios: many(agentAudio),
	passkeys: many(passkeys),
	webauthnChallenges: many(webauthnChallenges),
	sessions: many(sessions),
	pushSubscriptions: many(pushSubscriptions),
	pairingCodes: many(pairingCodes),
	wallets: many(wallets),
	contacts_linkedUserId: many(contacts, {
		relationName: "contacts_linkedUserId_users_id"
	}),
	contacts_userId: many(contacts, {
		relationName: "contacts_userId_users_id"
	}),
	conversations: many(conversations),
	paymentRequests_payerUserId: many(paymentRequests, {
		relationName: "paymentRequests_payerUserId_users_id"
	}),
	paymentRequests_requesterUserId: many(paymentRequests, {
		relationName: "paymentRequests_requesterUserId_users_id"
	}),
	bookings: many(bookings),
	agentRuns: many(agentRuns),
	transactions: many(transactions),
	approvals: many(approvals),
	events: many(events),
}));

export const walletsRelations = relations(wallets, ({one, many}) => ({
	automationRules: many(automationRules),
	user: one(users, {
		fields: [wallets.userId],
		references: [users.id]
	}),
	allowances: many(allowances),
	walletSigners: many(walletSigners),
	transactions: many(transactions),
	approvals: many(approvals),
}));

export const automationRunsRelations = relations(automationRuns, ({one}) => ({
	automationRule: one(automationRules, {
		fields: [automationRuns.ruleId],
		references: [automationRules.id]
	}),
	transaction: one(transactions, {
		fields: [automationRuns.transactionId],
		references: [transactions.id]
	}),
	user: one(users, {
		fields: [automationRuns.userId],
		references: [users.id]
	}),
}));

export const transactionsRelations = relations(transactions, ({one, many}) => ({
	automationRuns: many(automationRuns),
	agentRun: one(agentRuns, {
		fields: [transactions.agentRunId],
		references: [agentRuns.id]
	}),
	approval: one(approvals, {
		fields: [transactions.approvalId],
		references: [approvals.id]
	}),
	token_boughtTokenId: one(tokens, {
		fields: [transactions.boughtTokenId],
		references: [tokens.id],
		relationName: "transactions_boughtTokenId_tokens_id"
	}),
	contact: one(contacts, {
		fields: [transactions.userId],
		references: [contacts.id]
	}),
	paymentRequest: one(paymentRequests, {
		fields: [transactions.paymentRequestId],
		references: [paymentRequests.id]
	}),
	token_tokenId: one(tokens, {
		fields: [transactions.tokenId],
		references: [tokens.id],
		relationName: "transactions_tokenId_tokens_id"
	}),
	user: one(users, {
		fields: [transactions.userId],
		references: [users.id]
	}),
	wallet: one(wallets, {
		fields: [transactions.userId],
		references: [wallets.id]
	}),
}));

export const agentAudioRelations = relations(agentAudio, ({one}) => ({
	user: one(users, {
		fields: [agentAudio.userId],
		references: [users.id]
	}),
}));

export const passkeysRelations = relations(passkeys, ({one, many}) => ({
	user: one(users, {
		fields: [passkeys.userId],
		references: [users.id]
	}),
	walletSigners: many(walletSigners),
}));

export const webauthnChallengesRelations = relations(webauthnChallenges, ({one}) => ({
	approval: one(approvals, {
		fields: [webauthnChallenges.approvalId],
		references: [approvals.id]
	}),
	user: one(users, {
		fields: [webauthnChallenges.userId],
		references: [users.id]
	}),
}));

export const sessionsRelations = relations(sessions, ({one, many}) => ({
	user: one(users, {
		fields: [sessions.userId],
		references: [users.id]
	}),
	pairingCodes: many(pairingCodes),
}));

export const pushSubscriptionsRelations = relations(pushSubscriptions, ({one}) => ({
	user: one(users, {
		fields: [pushSubscriptions.userId],
		references: [users.id]
	}),
}));

export const pairingCodesRelations = relations(pairingCodes, ({one}) => ({
	approval: one(approvals, {
		fields: [pairingCodes.approvalId],
		references: [approvals.id]
	}),
	session: one(sessions, {
		fields: [pairingCodes.sessionId],
		references: [sessions.id]
	}),
	walletSigner: one(walletSigners, {
		fields: [pairingCodes.signerId],
		references: [walletSigners.id]
	}),
	user: one(users, {
		fields: [pairingCodes.userId],
		references: [users.id]
	}),
}));

export const walletSignersRelations = relations(walletSigners, ({one, many}) => ({
	pairingCodes: many(pairingCodes),
	allowances: many(allowances),
	passkey: one(passkeys, {
		fields: [walletSigners.passkeyId],
		references: [passkeys.id]
	}),
	wallet: one(wallets, {
		fields: [walletSigners.walletId],
		references: [wallets.id]
	}),
	contactAddresses: many(contactAddresses),
	approvals: many(approvals),
}));

export const allowancesRelations = relations(allowances, ({one}) => ({
	walletSigner: one(walletSigners, {
		fields: [allowances.walletId],
		references: [walletSigners.id]
	}),
	token: one(tokens, {
		fields: [allowances.tokenId],
		references: [tokens.id]
	}),
	wallet: one(wallets, {
		fields: [allowances.walletId],
		references: [wallets.id]
	}),
}));

export const tokensRelations = relations(tokens, ({many}) => ({
	allowances: many(allowances),
	merchantSlots: many(merchantSlots),
	paymentRequests: many(paymentRequests),
	transactions_boughtTokenId: many(transactions, {
		relationName: "transactions_boughtTokenId_tokens_id"
	}),
	transactions_tokenId: many(transactions, {
		relationName: "transactions_tokenId_tokens_id"
	}),
}));

export const merchantSlotsRelations = relations(merchantSlots, ({one, many}) => ({
	merchant: one(merchants, {
		fields: [merchantSlots.merchantId],
		references: [merchants.id]
	}),
	token: one(tokens, {
		fields: [merchantSlots.tokenId],
		references: [tokens.id]
	}),
	bookings: many(bookings),
}));

export const merchantsRelations = relations(merchants, ({many}) => ({
	merchantSlots: many(merchantSlots),
	contacts: many(contacts),
	paymentRequests: many(paymentRequests),
	bookings: many(bookings),
}));

export const contactsRelations = relations(contacts, ({one, many}) => ({
	user_linkedUserId: one(users, {
		fields: [contacts.linkedUserId],
		references: [users.id],
		relationName: "contacts_linkedUserId_users_id"
	}),
	merchant: one(merchants, {
		fields: [contacts.merchantId],
		references: [merchants.id]
	}),
	user_userId: one(users, {
		fields: [contacts.userId],
		references: [users.id],
		relationName: "contacts_userId_users_id"
	}),
	contactAddresses: many(contactAddresses),
	transactions: many(transactions),
}));

export const conversationsRelations = relations(conversations, ({one, many}) => ({
	user: one(users, {
		fields: [conversations.userId],
		references: [users.id]
	}),
	agentRuns: many(agentRuns),
	agentEvents: many(agentEvents),
}));

export const paymentRequestsRelations = relations(paymentRequests, ({one, many}) => ({
	user_payerUserId: one(users, {
		fields: [paymentRequests.payerUserId],
		references: [users.id],
		relationName: "paymentRequests_payerUserId_users_id"
	}),
	merchant: one(merchants, {
		fields: [paymentRequests.requesterMerchantId],
		references: [merchants.id]
	}),
	user_requesterUserId: one(users, {
		fields: [paymentRequests.requesterUserId],
		references: [users.id],
		relationName: "paymentRequests_requesterUserId_users_id"
	}),
	token: one(tokens, {
		fields: [paymentRequests.tokenId],
		references: [tokens.id]
	}),
	bookings: many(bookings),
	transactions: many(transactions),
}));

export const bookingsRelations = relations(bookings, ({one}) => ({
	agentRun: one(agentRuns, {
		fields: [bookings.agentRunId],
		references: [agentRuns.id]
	}),
	merchant: one(merchants, {
		fields: [bookings.merchantId],
		references: [merchants.id]
	}),
	paymentRequest: one(paymentRequests, {
		fields: [bookings.paymentRequestId],
		references: [paymentRequests.id]
	}),
	merchantSlot: one(merchantSlots, {
		fields: [bookings.merchantId],
		references: [merchantSlots.id]
	}),
	user: one(users, {
		fields: [bookings.userId],
		references: [users.id]
	}),
}));

export const agentRunsRelations = relations(agentRuns, ({one, many}) => ({
	bookings: many(bookings),
	conversation: one(conversations, {
		fields: [agentRuns.conversationId],
		references: [conversations.id]
	}),
	user: one(users, {
		fields: [agentRuns.userId],
		references: [users.id]
	}),
	agentMessages: many(agentMessages),
	transactions: many(transactions),
	approvals: many(approvals),
	agentEvents: many(agentEvents),
}));

export const agentMessagesRelations = relations(agentMessages, ({one}) => ({
	agentRun: one(agentRuns, {
		fields: [agentMessages.runId],
		references: [agentRuns.id]
	}),
}));

export const contactAddressesRelations = relations(contactAddresses, ({one}) => ({
	walletSigner: one(walletSigners, {
		fields: [contactAddresses.confirmedBySignerId],
		references: [walletSigners.id]
	}),
	contact: one(contacts, {
		fields: [contactAddresses.contactId],
		references: [contacts.id]
	}),
}));

export const eventsRelations = relations(events, ({one}) => ({
	user: one(users, {
		fields: [events.userId],
		references: [users.id]
	}),
}));

export const agentEventsRelations = relations(agentEvents, ({one}) => ({
	conversation: one(conversations, {
		fields: [agentEvents.conversationId],
		references: [conversations.id]
	}),
	agentRun: one(agentRuns, {
		fields: [agentEvents.runId],
		references: [agentRuns.id]
	}),
}));