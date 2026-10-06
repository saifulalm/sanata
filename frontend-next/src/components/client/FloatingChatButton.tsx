"use client";

/**
 * FloatingChatButton — WhatsApp-style chat FAB
 * Muncul di project detail page, click untuk open chat panel
 */

import React, { useState } from "react";
import clsx from "clsx";
import { MessageSquare, X, Loader2 } from "lucide-react";
import ChatPanel from "./ChatPanel";
import { getOrCreateConversation } from "@/lib/conversationApi";

interface FloatingChatButtonProps {
  projectId: string;
}

export default function FloatingChatButton({ projectId }: FloatingChatButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);

  const handleOpen = async () => {
    setIsOpen(true);
    // Check for unread messages
    try {
      const conv = await getOrCreateConversation(projectId);
      if (conv?.conversation) {
        setUnreadCount(conv.conversation.unreadClientCount);
      }
    } catch {
      // ignore
    }
  };

  return (
    <>
      {/* Floating Button */}
      <button
        onClick={handleOpen}
        className={clsx(
          "fixed z-50 rounded-full shadow-2xl transition-all duration-300",
          "bg-gradient-to-r from-desert-400 to-amber-500 hover:shadow-desert-400/40",
          "w-14 h-14 flex items-center justify-center",
          "hover:scale-110 active:scale-95"
        )}
        style={{
          bottom: "24px",
          right: "24px",
          boxShadow: "0 8px 32px rgba(201, 173, 130, 0.4)",
        }}
        title="Chat dengan Project Manager"
      >
        {isLoading ? (
          <Loader2 className="w-6 h-6 text-charcoal-900 animate-spin" />
        ) : (
          <MessageSquare className="w-6 h-6 text-charcoal-900" />
        )}

        {/* Unread badge */}
        {unreadCount > 0 && (
          <span
            className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1.5 bg-red-500 text-white text-xs font-bold rounded-full flex items-center justify-center animate-pulse"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {/* Chat Panel Overlay */}
      {isOpen && (
        <div
          className="fixed z-50 flex flex-col"
          style={{
            bottom: "90px",
            right: "24px",
            width: "min(420px, calc(100vw - 48px))",
            maxHeight: "min(600px, calc(100vh - 120px))",
          }}
        >
          {/* Panel wrapper with shadow */}
          <div className="flex flex-col rounded-2xl overflow-hidden shadow-2xl border border-charcoal-700">
            <ChatPanel
              projectId={projectId}
              onClose={() => setIsOpen(false)}
              isEmbedded={true}
            />
          </div>
        </div>
      )}
    </>
  );
}
