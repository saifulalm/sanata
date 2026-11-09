"use client";

import { forwardRef } from "react";
import clsx from "clsx";
import { Mail, Phone, ExternalLink, MoreHorizontal, User } from "lucide-react";

// ============================================================================
// Types
// ============================================================================

export interface TeamMemberCardProps {
  /** Member ID */
  id: string;
  /** Member name */
  name: string;
  /** Member role/position */
  role?: string;
  /** Avatar image URL */
  avatar?: string;
  /** Phone number */
  phone?: string;
  /** Email address */
  email?: string;
  /** Department */
  department?: string;
  /** Show contact buttons */
  showContactButtons?: boolean;
  /** Click handler */
  onClick?: () => void;
  /** More options handler */
  onMoreClick?: () => void;
  /** Loading state */
  isLoading?: boolean;
  /** Additional CSS classes */
  className?: string;
}

// ============================================================================
// Helper Functions
// ============================================================================

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((part) => part.charAt(0))
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function generateAvatarColor(name: string): string {
  const colors = [
    // Palet avatar deterministik — tetap dalam warna brand (Desert + Charcoal)
    "from-desert-400 to-desert-600",
    "from-charcoal-400 to-charcoal-600",
    "from-desert-300 to-desert-500",
    "from-charcoal-500 to-charcoal-700",
    "from-desert-500 to-desert-700",
    "from-charcoal-300 to-charcoal-500",
    "from-desert-200 to-desert-400",
    "from-charcoal-400 to-desert-500",
  ];

  const hash = name.split("").reduce((acc, char) => {
    return char.charCodeAt(0) + ((acc << 5) - acc);
  }, 0);

  return colors[Math.abs(hash) % colors.length];
}

// ============================================================================
// Component
// ============================================================================

/**
 * TeamMemberCard - Display a team member with avatar, name, role, and contact options
 *
 * @example
 * ```tsx
 * <TeamMemberCard
 *   id="user-1"
 *   name="Ahmad Wijaya"
 *   role="Project Manager"
 *   email="ahmad.wijaya@sanatagroup.id"
 *   phone="+62 812 3456 7890"
 * />
 *
 * // Without contact buttons
 * <TeamMemberCard
 *   name="Budi Santoso"
 *   role="Site Engineer"
 *   showContactButtons={false}
 * />
 * ```
 */
export const TeamMemberCard = forwardRef<HTMLDivElement, TeamMemberCardProps>(
  (
    {
      id,
      name,
      role,
      avatar,
      phone,
      email,
      department,
      showContactButtons = true,
      onClick,
      onMoreClick,
      isLoading = false,
      className,
    },
    ref
  ) => {
    const initials = getInitials(name);
    const avatarGradient = generateAvatarColor(name);

    // Loading skeleton
    if (isLoading) {
      return (
        <div
          ref={ref}
          className={clsx(
            "bg-charcoal-800 rounded-xl border border-charcoal-600 p-5",
            className
          )}
          role="status"
          aria-label="Loading team member"
        >
          <div className="flex flex-col items-center text-center">
            <div className="w-16 h-16 bg-charcoal-700 rounded-full animate-pulse mb-3" />
            <div className="h-4 w-24 bg-charcoal-700 rounded animate-pulse mb-2" />
            <div className="h-3 w-16 bg-charcoal-700 rounded animate-pulse" />
          </div>
        </div>
      );
    }

    return (
      <div
        ref={ref}
        className={clsx(
          "bg-charcoal-800 rounded-xl border border-charcoal-600 p-5",
          "group transition-all duration-200",
          onClick && "cursor-pointer hover:shadow-md hover:border-desert-400/50",
          className
        )}
        role="button"
        tabIndex={onClick ? 0 : undefined}
        onClick={onClick}
        onKeyDown={
          onClick
            ? (e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onClick();
                }
              }
            : undefined
        }
      >
        {/* Avatar */}
        <div className="flex flex-col items-center text-center mb-4">
          <div className="relative mb-3">
            {avatar ? (
              <img
                src={avatar}
                alt={`${name}'s avatar`}
                className="w-16 h-16 rounded-full object-cover ring-4 ring-charcoal-700"
              />
            ) : (
              <div
                className={clsx(
                  "w-16 h-16 rounded-full bg-gradient-to-br flex items-center justify-center text-white text-xl font-bold ring-4 ring-charcoal-700",
                  avatarGradient
                )}
                role="img"
                aria-label={`${name}'s avatar`}
              >
                {initials}
              </div>
            )}

            {/* Online indicator (optional) */}
            <span className="absolute bottom-0 right-0 w-4 h-4 bg-emerald-500 rounded-full border-2 border-charcoal-700" />
          </div>

          {/* Name */}
          <h4 className="font-semibold text-white">{name}</h4>

          {/* Role */}
          {role && (
            <p className="text-sm text-slate-400 mt-0.5">{role}</p>
          )}

          {/* Department */}
          {department && !role && (
            <p className="text-sm text-slate-500 mt-0.5">{department}</p>
          )}
        </div>

        {/* Contact buttons */}
        {showContactButtons && (phone || email) && (
          <div className="flex items-center justify-center gap-2">
            {phone && (
              <a
                href={`tel:${phone}`}
                className={clsx(
                  "flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-sm font-medium transition-colors",
                  "bg-charcoal-700 text-slate-300 hover:bg-charcoal-600"
                )}
                onClick={(e) => e.stopPropagation()}
              >
                <Phone className="w-4 h-4" />
                <span className="hidden sm:inline">Telepon</span>
              </a>
            )}

            {email && (
              <a
                href={`mailto:${email}`}
                className={clsx(
                  "flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-sm font-medium transition-colors",
                  "bg-desert-400/10 text-desert-400 hover:bg-desert-400/20"
                )}
                onClick={(e) => e.stopPropagation()}
              >
                <Mail className="w-4 h-4" />
                <span className="hidden sm:inline">Email</span>
              </a>
            )}
          </div>
        )}

        {/* More button */}
        {onMoreClick && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onMoreClick();
            }}
            className={clsx(
              "absolute top-3 right-3 p-2 rounded-lg transition-colors",
              "text-slate-400 hover:text-slate-200 hover:bg-charcoal-700",
              "opacity-0 group-hover:opacity-100"
            )}
            aria-label="More options"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>
        )}
      </div>
    );
  }
);

TeamMemberCard.displayName = "TeamMemberCard";

// ============================================================================
// Compact Variant
// ============================================================================

export interface TeamMemberCompactProps {
  name: string;
  role?: string;
  avatar?: string;
  phone?: string;
  email?: string;
  onClick?: () => void;
  className?: string;
}

/**
 * TeamMemberCompact - Compact horizontal team member display
 *
 * @example
 * ```tsx
 * <TeamMemberCompact
 *   name="Ahmad Wijaya"
 *   role="Project Manager"
 *   phone="+62 812 3456 7890"
 * />
 * ```
 */
export const TeamMemberCompact = forwardRef<HTMLDivElement, TeamMemberCompactProps>(
  ({ name, role, avatar, phone, email, onClick, className }, ref) => {
    const initials = getInitials(name);
    const avatarGradient = generateAvatarColor(name);

    return (
      <div
        ref={ref}
        className={clsx(
          "flex items-center gap-3 p-2 rounded-lg",
          "hover:bg-charcoal-700",
          onClick && "cursor-pointer transition-colors",
          className
        )}
        onClick={onClick}
        role={onClick ? "button" : undefined}
        tabIndex={onClick ? 0 : undefined}
      >
        {/* Avatar */}
        {avatar ? (
          <img
            src={avatar}
            alt={`${name}'s avatar`}
            className="w-10 h-10 rounded-full object-cover"
          />
        ) : (
          <div
            className={clsx(
              "w-10 h-10 rounded-full bg-gradient-to-br flex items-center justify-center text-white text-sm font-semibold",
              avatarGradient
            )}
          >
            {initials}
          </div>
        )}

        {/* Info */}
        <div className="flex-1 min-w-0">
          <p className="font-medium text-white truncate">{name}</p>
          {role && (
            <p className="text-xs text-slate-400 truncate">{role}</p>
          )}
        </div>

        {/* Quick actions */}
        {(phone || email) && (
          <div className="flex items-center gap-1">
            {phone && (
              <a
                href={`tel:${phone}`}
                className="p-2 text-slate-400 hover:text-desert-400 hover:bg-desert-400/10 rounded-lg transition-colors"
                onClick={(e) => e.stopPropagation()}
              >
                <Phone className="w-4 h-4" />
              </a>
            )}
            {email && (
              <a
                href={`mailto:${email}`}
                className="p-2 text-slate-400 hover:text-desert-400 hover:bg-desert-400/10 rounded-lg transition-colors"
                onClick={(e) => e.stopPropagation()}
              >
                <Mail className="w-4 h-4" />
              </a>
            )}
          </div>
        )}
      </div>
    );
  }
);

TeamMemberCompact.displayName = "TeamMemberCompact";

// ============================================================================
// Export
// ============================================================================

export default TeamMemberCard;
