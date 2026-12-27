# InTracker Firestore Security Specification

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every record across `businesses`, `customers`, `quotations`, `followup_sequences`, `followup_messages`, `conversations`, `notifications`, `subscriptions`, and `activity_logs` carries `ownerId` and `businessId`. Read, list, create, update, and delete operations strictly require `request.auth.uid == ownerId`.
2. **Verified Identity**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Immutable Ownership & Timestamps**: `ownerId`, `businessId`, and `createdAt` cannot change after creation. `createdAt == request.time` on create; `updatedAt == request.time` on update.
4. **Parent Existence**: Creating records referencing `businessId` verifies that `/businesses/$(businessId)` exists and belongs to `request.auth.uid`.
5. **Terminal State Locking**: Once a quotation reaches `Won` or `Lost`, status, amount, and automation cannot be reactivated; only `internalNotes` and `updatedAt` can be updated.
6. **Append-Only Audit Trail**: `activity_logs` can be created and read by the owner, never updated or deleted.
7. **PII Isolation**: User emails, customer emails, phone numbers, and addresses are never readable by any user other than their verified owner.
8. **Strict Key Allowlists & Size Bounds**: Every create enforces `hasAll` + `hasOnly`; every update is action-scoped via `affectedKeys().hasOnly(...)`; every string and list has explicit `.size()` limits.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read** of `/quotations/{id}` without auth token.
2. **Cross-tenant get/list** where User B queries `/customers` or `/quotations` owned by User A.
3. **Owner spoofing** on create: User A writes `/quotations/q1` with `ownerId: "userB"`.
4. **Shadow field injection** on create: valid quotation plus `"isVerified": true`.
5. **Ghost update** on `/users/{uid}` injecting `"role": "admin"`.
6. **Unverified email write**: `email_verified: false` creating a `/businesses/{id}` record.
7. **ID poisoning**: creating `/customers/{1500-char-invalid-id}`.
8. **Orphaned quotation**: creating `/quotations/q1` with non-existent `businessId: "ghost-biz"`.
9. **Timestamp forgery**: creating `/customers/c1` with client-chosen `createdAt` instead of `request.time`.
10. **Terminal state resurrection**: updating a `Won` quotation back to `Sent` with `automationStatus: "active"`.
11. **Value poisoning**: updating `/quotations/q1` with `amount: "not-a-number"` or 5KB `jobTitle`.
12. **Audit log tampering**: deleting or updating an existing `/activity_logs/{logId}` document.
