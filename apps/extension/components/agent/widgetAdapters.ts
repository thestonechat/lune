import type { WidgetAdapters } from '@lune/ui/chat';
import { ApprovalWidget } from './ApprovalWidget';

/** The extension's side of the shared chat cards: approvals sign with the vault password, right in the panel. */
export const widgetAdapters: WidgetAdapters = { Approval: ApprovalWidget };
