import { z } from 'zod';

export const productIdSchema = z.enum(['mortgage', 'realty']);
export type ProductId = z.infer<typeof productIdSchema>;
export const offeringIdSchema = z.enum(['mortgage', 'realty', 'complete']);
export type OfferingId = z.infer<typeof offeringIdSchema>;

// Commercial offerings expand to product entitlements, never roles or permissions.
export const PRODUCT_CATALOG = {
  mortgage: { name: 'Maestro Mortgage', products: ['mortgage'] },
  realty: { name: 'Maestro Realty', products: ['realty'] },
  complete: { name: 'Maestro Complete', products: ['mortgage', 'realty'] },
} as const satisfies Record<OfferingId, { name: string; products: readonly ProductId[] }>;

export const permissionSchema = z.enum([
  'mortgage.capabilities.read', 'mortgage.borrowers.read', 'mortgage.referrals.read',
  'realty.capabilities.read', 'realty.listings.read', 'realty.referrals.read',
]);
export type ProductPermission = z.infer<typeof permissionSchema>;
export const entitlementSnapshotSchema = z.strictObject({
  contractVersion: z.literal(1),
  tenantId: z.uuid(),
  revision: z.number().int().nonnegative(),
  products: z.array(productIdSchema).max(2),
  validUntil: z.iso.datetime({ offset: true }),
});
export type EntitlementSnapshotV1 = z.infer<typeof entitlementSnapshotSchema>;

// Parsing validates shape, not provenance. Only a server-owned resolver supplies this context.
export const accessContextSchema = z.strictObject({
  subjectId: z.uuid(),
  tenantId: z.uuid(),
  membershipStatus: z.enum(['active', 'suspended']),
  entitlements: entitlementSnapshotSchema,
  permissions: z.array(permissionSchema),
});
export type TrustedAccessContext = z.infer<typeof accessContextSchema>;
export type AccessRequirement = {
  tenantId: string;
  product: ProductId;
  permission: ProductPermission;
};
export type AccessDecision =
  | { allowed: true }
  | { allowed: false; reason: 'unauthenticated' | 'invalid-context' | 'inactive-membership'
    | 'tenant-mismatch' | 'entitlements-expired' | 'product-not-entitled' | 'permission-denied'
    | 'collaboration-not-authorized' };

export function evaluateProductAccess(
  context: unknown, requirement: AccessRequirement, now = new Date(),
): AccessDecision {
  if (context == null) return { allowed: false, reason: 'unauthenticated' };
  const parsed = accessContextSchema.safeParse(context);
  if (!parsed.success || !Number.isFinite(now.getTime())) return { allowed: false, reason: 'invalid-context' };
  const identity = parsed.data;
  if (identity.membershipStatus !== 'active') return { allowed: false, reason: 'inactive-membership' };
  if (identity.tenantId !== requirement.tenantId || identity.entitlements.tenantId !== identity.tenantId) {
    return { allowed: false, reason: 'tenant-mismatch' };
  }
  if (Date.parse(identity.entitlements.validUntil) <= now.getTime()) return { allowed: false, reason: 'entitlements-expired' };
  if (!identity.entitlements.products.includes(requirement.product)) return { allowed: false, reason: 'product-not-entitled' };
  if (!requirement.permission.startsWith(requirement.product + '.') ||
      !identity.permissions.includes(requirement.permission)) return { allowed: false, reason: 'permission-denied' };
  return { allowed: true };
}

// Future sharing accepts only a source-owned, explicit, expiring referral-summary grant.
// Financial documents and borrower financial fields are deliberately outside this contract.
export const collaborationGrantSchema = z.strictObject({
  contractVersion: z.literal(1),
  grantId: z.uuid(),
  tenantId: z.uuid(),
  sourceProduct: productIdSchema,
  targetProduct: productIdSchema,
  recipientSubjectId: z.uuid(),
  resourceId: z.uuid(),
  scope: z.literal('referral.summary.read'),
  dataClassification: z.literal('referral-summary'),
  validUntil: z.iso.datetime({ offset: true }),
  revoked: z.boolean(),
});
export type CollaborationGrantV1 = z.infer<typeof collaborationGrantSchema>;
export type CollaborationRequirement = {
  tenantId: string; sourceProduct: ProductId; targetProduct: ProductId;
  resourceId: string; scope: 'referral.summary.read';
};

export function evaluateCollaborationAccess(
  context: unknown, trustedGrant: unknown, requirement: CollaborationRequirement, now = new Date(),
): AccessDecision {
  const permission: ProductPermission = requirement.targetProduct === 'mortgage'
    ? 'mortgage.referrals.read' : 'realty.referrals.read';
  const base = evaluateProductAccess(context, {
    tenantId: requirement.tenantId, product: requirement.targetProduct, permission,
  }, now);
  if (!base.allowed) return base;
  const identity = accessContextSchema.parse(context);
  const parsed = collaborationGrantSchema.safeParse(trustedGrant);
  if (!parsed.success) return { allowed: false, reason: 'collaboration-not-authorized' };
  const grant = parsed.data;
  if (requirement.scope !== 'referral.summary.read' ||
      requirement.sourceProduct === requirement.targetProduct ||
      !identity.entitlements.products.includes(requirement.sourceProduct) ||
      grant.tenantId !== identity.tenantId || grant.recipientSubjectId !== identity.subjectId ||
      grant.sourceProduct !== requirement.sourceProduct || grant.targetProduct !== requirement.targetProduct ||
      grant.resourceId !== requirement.resourceId || grant.scope !== requirement.scope ||
      grant.revoked || Date.parse(grant.validUntil) <= now.getTime()) {
    return { allowed: false, reason: 'collaboration-not-authorized' };
  }
  return { allowed: true };
}

export const productBoundaryCapabilitiesSchema = z.strictObject({
  product: productIdSchema,
  service: z.enum(['mortgage-core', 'realty-core']),
  customerDataEnabled: z.literal(false),
});
export type ProductBoundaryCapabilities = z.infer<typeof productBoundaryCapabilitiesSchema>;
