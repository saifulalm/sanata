/**
 * Client Portal Consistency Check Script
 * Run: cd backend && npx tsx src/scripts/check-client-consistency.ts
 * 
 * This script:
 * 1. Audits all client portal data for consistency issues
 * 2. Optionally auto-fixes common issues
 * 3. Reports findings
 */

import { auditClientPortalConsistency, fixClientPortalConsistency, getClientPortalHealthStats } from "@/utils/clientPortalConsistency";

const args = process.argv.slice(2);
const autoFix = args.includes("--fix") || args.includes("-f");
const verbose = args.includes("--verbose") || args.includes("-v");

async function main() {
  console.log("\n" + "=".repeat(60));
  console.log("CLIENT PORTAL DATA CONSISTENCY CHECK");
  console.log("=".repeat(60) + "\n");

  // Get health stats first
  console.log("📊 HEALTH STATS:");
  console.log("-".repeat(40));
  const stats = await getClientPortalHealthStats();
  console.log(`  Clients: ${stats.clients.active}/${stats.clients.total} active`);
  console.log(`  Access: ${stats.access.active} active, ${stats.access.orphan} orphan`);
  console.log(`  Expired but ACTIVE: ${stats.access.expiredButActive}`);
  console.log(`  Notifications: ${stats.notifications.unread} unread / ${stats.notifications.total} total`);
  console.log("");

  // Run audit
  console.log("🔍 RUNNING CONSISTENCY AUDIT...");
  console.log("-".repeat(40));
  const auditResult = await auditClientPortalConsistency();

  if (auditResult.issues.length === 0) {
    console.log("✅ No consistency issues found!");
  } else {
    console.log(`⚠️  Found ${auditResult.issues.length} issue(s):\n`);
    
    for (const issue of auditResult.issues) {
      const icon = issue.severity === "ERROR" ? "❌" : "⚠️";
      console.log(`${icon} [${issue.severity}] ${issue.type}`);
      console.log(`   ${issue.description}`);
      if (verbose) {
        console.log(`   IDs: ${issue.affectedIds.slice(0, 5).join(", ")}${issue.affectedIds.length > 5 ? "..." : ""}`);
        console.log(`   Fix: ${issue.suggestedAction}`);
      }
      console.log("");
    }
  }

  // Auto-fix if requested
  if (autoFix) {
    console.log("\n🔧 AUTO-FIXING ISSUES...");
    console.log("-".repeat(40));
    
    const fixResult = await fixClientPortalConsistency({
      deleteOrphanAccess: true,
      deleteOrphanNotifications: true,
      suspendExpiredAccess: true,
    });

    if (fixResult.fixed === 0) {
      console.log("✅ No issues to fix.");
    } else {
      console.log(`✅ Fixed ${fixResult.fixed} issue(s):`);
      for (const detail of fixResult.details) {
        console.log(`   - ${detail}`);
      }
    }
  } else {
    console.log("\n💡 Run with --fix to auto-fix issues");
  }

  console.log("\n" + "=".repeat(60));
  console.log(`Check completed at: ${auditResult.timestamp.toISOString()}`);
  console.log("=".repeat(60) + "\n");

  process.exit(auditResult.summary.orphanClientAccess > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error("❌ Consistency check failed:", err);
  process.exit(1);
});
