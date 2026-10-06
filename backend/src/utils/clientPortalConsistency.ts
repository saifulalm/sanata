/**
 * Client Portal Data Consistency Utilities
 * 
 * Functions for maintaining data integrity between:
 * - Client accounts and project access
 * - Project access and actual projects
 * - Notifications and referenced entities
 */

import { prisma } from "@/lib/prisma";

/**
 * Audit result for orphan records
 */
export interface ConsistencyAuditResult {
  timestamp: Date;
  issues: ConsistencyIssue[];
  summary: {
    totalIssues: number;
    orphanClientAccess: number;
    orphanNotifications: number;
    expiredAccess: number;
    invalidAccessRecords: number;
  };
}

export interface ConsistencyIssue {
  type: "ORPHAN_ACCESS" | "ORPHAN_NOTIFICATION" | "EXPIRED_ACCESS" | "INVALID_PROJECT_ACCESS";
  severity: "WARNING" | "ERROR";
  description: string;
  affectedIds: string[];
  suggestedAction: string;
}

/**
 * Audit all client portal data for consistency issues
 * Run periodically or on-demand to detect orphan records
 */
export async function auditClientPortalConsistency(): Promise<ConsistencyAuditResult> {
  const issues: ConsistencyIssue[] = [];
  
  // 1. Find orphan client project access (access to non-existent projects)
  const allAccess = await prisma.clientProjectAccess.findMany({
    select: { id: true, clientId: true, rabId: true, status: true, expiresAt: true }
  });
  
  const allRabIds = new Set(
    (await prisma.rab.findMany({ select: { id: true } })).map(r => r.id)
  );
  
  const allClientIds = new Set(
    (await prisma.client.findMany({ select: { id: true } })).map(c => c.id)
  );

  // Check for orphan access (access to deleted projects)
  const orphanAccessRecords = allAccess.filter(a => !allRabIds.has(a.rabId));
  if (orphanAccessRecords.length > 0) {
    issues.push({
      type: "ORPHAN_ACCESS",
      severity: "ERROR",
      description: `Found ${orphanAccessRecords.length} client project access records pointing to non-existent projects`,
      affectedIds: orphanAccessRecords.map(a => a.id),
      suggestedAction: "Delete orphan access records: prisma.clientProjectAccess.deleteMany({ where: { id: { in: [...] } } })"
    });
  }

  // Check for invalid client access (client doesn't exist)
  const invalidClientAccess = allAccess.filter(a => !allClientIds.has(a.clientId));
  if (invalidClientAccess.length > 0) {
    issues.push({
      type: "INVALID_PROJECT_ACCESS",
      severity: "ERROR",
      description: `Found ${invalidClientAccess.length} access records for non-existent clients`,
      affectedIds: invalidClientAccess.map(a => a.id),
      suggestedAction: "Delete invalid access records using Prisma Studio or migration script"
    });
  }

  // Check for expired but still ACTIVE access records
  const now = new Date();
  const expiredActiveAccess = allAccess.filter(
    a => a.status === "ACTIVE" && a.expiresAt && a.expiresAt < now
  );
  if (expiredActiveAccess.length > 0) {
    issues.push({
      type: "EXPIRED_ACCESS",
      severity: "WARNING",
      description: `Found ${expiredActiveAccess.length} ACTIVE access records that have expired`,
      affectedIds: expiredActiveAccess.map(a => a.id),
      suggestedAction: "Consider changing status to 'SUSPENDED' or deleting expired records"
    });
  }

  // 2. Find orphan notifications (notifications referencing deleted projects)
  const allNotifications = await prisma.clientNotification.findMany({
    select: { id: true, rabId: true, clientId: true }
  });

  const orphanNotifications = allNotifications.filter(
    n => n.rabId && !allRabIds.has(n.rabId)
  );
  if (orphanNotifications.length > 0) {
    issues.push({
      type: "ORPHAN_NOTIFICATION",
      severity: "WARNING",
      description: `Found ${orphanNotifications.length} notifications for non-existent projects`,
      affectedIds: orphanNotifications.map(n => n.id),
      suggestedAction: "Delete orphan notifications: prisma.clientNotification.deleteMany({ where: { id: { in: [...] } } })"
    });
  }

  // Check for notifications for non-existent clients
  const invalidClientNotifications = allNotifications.filter(
    n => !allClientIds.has(n.clientId)
  );
  if (invalidClientNotifications.length > 0) {
    issues.push({
      type: "ORPHAN_NOTIFICATION",
      severity: "WARNING",
      description: `Found ${invalidClientNotifications.length} notifications for non-existent clients`,
      affectedIds: invalidClientNotifications.map(n => n.id),
      suggestedAction: "Delete orphan notifications for invalid clients"
    });
  }

  return {
    timestamp: new Date(),
    issues,
    summary: {
      totalIssues: issues.length,
      orphanClientAccess: orphanAccessRecords.length,
      orphanNotifications: orphanNotifications.length,
      expiredAccess: expiredActiveAccess.length,
      invalidAccessRecords: invalidClientAccess.length,
    }
  };
}

/**
 * Auto-fix common consistency issues
 * Use with caution - this makes database changes
 */
export async function fixClientPortalConsistency(options?: {
  deleteOrphanAccess?: boolean;
  deleteOrphanNotifications?: boolean;
  suspendExpiredAccess?: boolean;
}): Promise<{ fixed: number; details: string[] }> {
  const { 
    deleteOrphanAccess = false,
    deleteOrphanNotifications = false,
    suspendExpiredAccess = false
  } = options || {};

  let fixed = 0;
  const details: string[] = [];

  // Get all valid IDs
  const allRabIds = new Set(
    (await prisma.rab.findMany({ select: { id: true } })).map(r => r.id)
  );
  
  const allClientIds = new Set(
    (await prisma.client.findMany({ select: { id: true } })).map(c => c.id)
  );

  // 1. Delete orphan access records
  if (deleteOrphanAccess) {
    // Manual check since Prisma doesn't support rab: null easily
    const allAccess = await prisma.clientProjectAccess.findMany({ select: { id: true, rabId: true, clientId: true } });
    const orphanIds = allAccess
      .filter(a => !allRabIds.has(a.rabId) || !allClientIds.has(a.clientId))
      .map(a => a.id);

    if (orphanIds.length > 0) {
      await prisma.clientProjectAccess.deleteMany({
        where: { id: { in: orphanIds } }
      });
      fixed += orphanIds.length;
      details.push(`Deleted ${orphanIds.length} orphan client project access records`);
    }
  }

  // 2. Delete orphan notifications
  if (deleteOrphanNotifications) {
    const allNotifications = await prisma.clientNotification.findMany({ select: { id: true, rabId: true, clientId: true } });
    const orphanNotificationIds = allNotifications
      .filter(n => (n.rabId && !allRabIds.has(n.rabId)) || !allClientIds.has(n.clientId))
      .map(n => n.id);

    if (orphanNotificationIds.length > 0) {
      await prisma.clientNotification.deleteMany({
        where: { id: { in: orphanNotificationIds } }
      });
      fixed += orphanNotificationIds.length;
      details.push(`Deleted ${orphanNotificationIds.length} orphan notifications`);
    }
  }

  // 3. Suspend expired access
  if (suspendExpiredAccess) {
    const result = await prisma.clientProjectAccess.updateMany({
      where: {
        status: "ACTIVE",
        expiresAt: { not: null, lt: new Date() }
      },
      data: { status: "SUSPENDED" }
    });
    
    if (result.count > 0) {
      fixed += result.count;
      details.push(`Suspended ${result.count} expired access records`);
    }
  }

  return { fixed, details };
}

/**
 * Verify client access is still valid before showing project data
 * Call this in getClientProjects and other client-facing functions
 */
export async function verifyClientAccess(
  clientId: string, 
  rabId: string
): Promise<{ valid: boolean; reason?: string }> {
  // Check client exists
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { isActive: true }
  });
  
  if (!client) {
    return { valid: false, reason: "Client not found" };
  }
  
  if (!client.isActive) {
    return { valid: false, reason: "Client account is inactive" };
  }

  // Check access exists and is active
  const access = await prisma.clientProjectAccess.findUnique({
    where: { clientId_rabId: { clientId, rabId } }
  });
  
  if (!access) {
    return { valid: false, reason: "No access to this project" };
  }
  
  if (access.status !== "ACTIVE") {
    return { valid: false, reason: `Access status is ${access.status}` };
  }
  
  // Check if access has expired
  if (access.expiresAt && access.expiresAt < new Date()) {
    return { valid: false, reason: "Access has expired" };
  }

  // Check project still exists
  const project = await prisma.rab.findUnique({
    where: { id: rabId },
    select: { id: true }
  });
  
  if (!project) {
    return { valid: false, reason: "Project no longer exists" };
  }

  return { valid: true };
}

/**
 * Sync client access status based on project status
 * If a project is archived/deleted, revoke client access
 */
export async function syncAccessWithProjectStatus(rabId: string): Promise<number> {
  const result = await prisma.clientProjectAccess.updateMany({
    where: { rabId },
    data: { status: "REVOKED" }
  });
  
  return result.count;
}

/**
 * Get summary statistics for client portal data health
 */
export async function getClientPortalHealthStats() {
  const [
    totalClients,
    activeClients,
    totalAccess,
    activeAccess,
    expiredAccess,
    orphanAccess,
    totalNotifications,
    unreadNotifications,
  ] = await Promise.all([
    prisma.client.count(),
    prisma.client.count({ where: { isActive: true } }),
    prisma.clientProjectAccess.count(),
    prisma.clientProjectAccess.count({ where: { status: "ACTIVE" } }),
    prisma.clientProjectAccess.count({ 
      where: { 
        status: "ACTIVE",
        expiresAt: { not: null, lt: new Date() }
      }
    }),
    // Count orphan access (need to do manually)
    (async () => {
      const allAccess = await prisma.clientProjectAccess.findMany({ select: { rabId: true } });
      const allRabIds = new Set((await prisma.rab.findMany({ select: { id: true } })).map(r => r.id));
      return allAccess.filter(a => !allRabIds.has(a.rabId)).length;
    })(),
    prisma.clientNotification.count(),
    prisma.clientNotification.count({ where: { isRead: false } }),
  ]);

  return {
    clients: {
      total: totalClients,
      active: activeClients,
    },
    access: {
      total: totalAccess,
      active: activeAccess,
      expiredButActive: expiredAccess,
      orphan: orphanAccess,
    },
    notifications: {
      total: totalNotifications,
      unread: unreadNotifications,
    },
  };
}
