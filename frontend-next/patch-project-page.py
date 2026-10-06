#!/usr/bin/env python3
"""
Surgical patcher for project/[id]/page.tsx
Applies targeted regex replacements to avoid multiline JSX issues.
"""
import re

path = "D:/laragon/www/sanata/frontend-next/src/app/client/(app)/project/[id]/page.tsx"
with open(path, "r", encoding="utf-8") as f:
    content = f.read()

original = content  # keep for debugging
changes = 0

def do_replace(old, new, desc=""):
    global content, changes
    if old not in content:
        print(f"  SKIP ({desc}): pattern not found")
        return False
    content = content.replace(old, new, 1)
    changes += 1
    print(f"  OK ({desc})")
    return True

def do_regex(pattern, new, desc=""):
    global content, changes
    m = re.search(pattern, content)
    if not m:
        print(f"  SKIP regex ({desc}): no match")
        return False
    content = content[:m.start()] + new + content[m.end():]
    changes += 1
    print(f"  OK regex ({desc})")
    return True

# ============================================================
print("P1: Imports...")
do_replace(
    '  List,\n} from "lucide-react";',
    '  List,\n} from "lucide-react";\nimport ChatPanel from "@/components/client/ChatPanel";\nimport FloatingChatButton from "@/components/client/FloatingChatButton";\nimport DocumentPreviewModal from "@/components/client/DocumentPreviewModal";',
    "lucide closing brace"
)

print("P2: TabId type...")
do_replace(
    'type TabId = "overview" | "progress" | "documents" | "team" | "updates" | "photos";',
    'type TabId = "overview" | "progress" | "documents" | "team" | "chat" | "photos";',
    "TabId"
)

print("P3: Tabs config...")
do_replace(
    '{ id: "photos", label: "Foto", icon: Camera, badge: photos.length > 0 ? photos.length : undefined },\n    { id: "updates", label: "Updates", icon: AlertTriangle },',
    '{ id: "photos", label: "Foto", icon: Camera, badge: photos.length > 0 ? photos.length : undefined },\n    { id: "chat", label: "Chat", icon: MessageSquare },',
    "tabs"
)

print("P4: previewDoc state...")
# Find DocumentsTab and add state after viewMode
docs_start = content.find('function DocumentsTab(props: { documents: ProjectDocument[] }) {')
if docs_start >= 0:
    docs_area = content[docs_start:docs_start+2000]
    vm_idx = docs_area.find('useState<"grid" | "list">("grid");')
    if vm_idx >= 0:
        insert_pos = docs_start + vm_idx + len('useState<"grid" | "list">("grid");')
        state_block = '\n  const [previewDoc, setPreviewDoc] = useState<{\n    name: string;\n    url: string;\n    type?: string;\n    size?: string;\n    letterDate?: string;\n    letterNumber?: string;\n  } | null>(null);'
        content = content[:insert_pos] + state_block + content[insert_pos:]
        print("  OK state (regex-free)")
    else:
        print("  SKIP state: viewMode not found")
else:
    print("  SKIP state: DocumentsTab not found")

print("P5+6: Eye buttons (in DocumentsTab)...")
# Use regex to find <a href={doc.url} target="_blank" multiline patterns
def replace_eye_tags(text):
    """Replace anchor tags with preview buttons using regex with DOTALL flag."""
    # Match multiline <a> with href={doc.url} and <Eye /> inside
    # We match the ENTIRE <a> tag content, replacing with <button>
    def replacer(m):
        # m.group() is the full <a>...</a> match
        tag_content = m.group()
        # Determine indent from first newline
        lines = tag_content.split('\n')
        indent = len(lines[0]) - len(lines[0].lstrip()) if lines else 0
        # Build replacement
        inner_indent = ' ' * (indent + 2)
        return f'{lines[0]}\n{inner_indent}onClick={{() => setPreviewDoc{{ name: doc.name, url: doc.url, type: doc.type === "invoice" || doc.type === "contract" ? "pdf" : "other", size: doc.size }})}\n{inner_indent}className="p-2 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-500/10 transition-colors" title="Preview">\n{inner_indent}  <Eye className="w-4 h-4" />\n{inner_indent}</button>'.replace('inner_indent', inner_indent)

    # Pattern: <a> tags containing href={doc.url} and <Eye />, across multiple lines
    new_text = re.sub(
        r'<a\s+href=\{doc\.url\}[^>]*target="_blank"[^>]*>[^<]*<Eye[^>]*/>[^<]*</a>',
        replacer,
        text,
        flags=re.DOTALL
    )
    return new_text

docs_start = content.find('function DocumentsTab')
docs_end = content.find('// Team Tab')
if docs_start >= 0 and docs_end > docs_start:
    docs_section = content[docs_start:docs_end]
    new_docs = replace_eye_tags(docs_section)
    if new_docs != docs_section:
        content = content[:docs_start] + new_docs + content[docs_end:]
        print("  OK Eye buttons replaced in DocumentsTab")
    else:
        print("  SKIP Eye buttons: no matches")
else:
    print("  SKIP Eye buttons: boundaries not found")

print("P7: DocumentPreviewModal (end of DocumentsTab)...")
# Insert modal AFTER the closing </div> of space-y-8 in DocumentsTab
docs_start = content.find('function DocumentsTab')
docs_end = content.find('// Team Tab')
docs_section = content[docs_start:docs_end]
# Find the last </div> in the docs section
last_div = docs_section.rfind('</div>')
if last_div >= 0:
    abs_last_div = docs_start + last_div + len('</div>')
    # Verify this </div> is followed by "  );\n}"
    after = content[abs_last_div:abs_last_div+30]
    print(f"  After </div>: {repr(after[:30])}")
    if after.strip().startswith(')'):
        modal_block = """
      {{/* Document Preview Modal */}}
      {{previewDoc && (
        <DocumentPreviewModal
          name={{previewDoc.name}}
          url={{previewDoc.url}}
          type={{previewDoc.type}}
          size={{previewDoc.size}}
          letterDate={{previewDoc.letterDate}}
          letterNumber={{previewDoc.letterNumber}}
          onClose={{() => setPreviewDoc(null)}}
        />
      )}}
""".replace('{{', '{').replace('}}', '}')
        # Strip triple braces
        modal_block = modal_block.replace('{{', '{').replace('}}', '}')
        insert_pos = abs_last_div
        content = content[:insert_pos] + '\n' + modal_block + content[insert_pos:]
        print("  OK Modal inserted")
    else:
        print(f"  SKIP Modal: wrong after-div context: {repr(after[:40]}")
else:
    print("  SKIP Modal: no closing </div> found")

print("P8: Chat tab render...")
do_replace(
    '{tab === "updates" && (\n          <UpdatesTab updates={mockUpdates} reports={reports} />\n        )}',
    '{tab === "chat" && (\n          <div className="space-y-6">\n            <div className="rounded-2xl bg-white/90 dark:bg-slate-800/90 backdrop-blur-sm border border-slate-200/50 dark:border-slate-700/50 p-6">\n              <div className="flex items-center gap-4">\n                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg">\n                  <MessageSquare className="w-6 h-6 text-white" />\n                </div>\n                <div>\n                  <h3 className="font-bold text-lg text-slate-900 dark:text-white">Chat dengan Project Manager</h3>\n                  <p className="text-sm text-slate-500 dark:text-slate-400">Komunikasi real-time dengan tim proyek</p>\n                </div>\n              </div>\n            </div>\n            <ChatPanel projectId={{id}} isEmbedded={{false}} />\n          </div>\n        )}',
    "updates tab replacement"
)

print("P9: FloatingChatButton (main layout)...")
# Add import
do_replace(
    'import clsx from "clsx";',
    'import clsx from "clsx";\nimport FloatingChatButton from "@/components/client/FloatingChatButton";',
    "import"
)
# Insert component in return
do_replace(
    '        {/* Tab Content */}\n        <div className="animate-fade-in">\n          {tab === "overview" && (',
    '        {/* Floating Chat Button */}\n        <FloatingChatButton projectId={id} />\n\n        {/* Tab Content */}\n        <div className="animate-fade-in">\n          {tab === "overview" && (',
    "floating button"
)

print("P10: DocumentsTab call...")
do_replace(
    '<DocumentsTab documents={mockDocuments} />',
    '<DocumentsTab documents={mockDocuments} projectId={id} />',
    "DocumentsTab call"
)

# Write result
with open(path, "w", encoding="utf-8") as f:
    f.write(content)

print(f"\n=== DONE: {changes} changes applied ===")
print(f"previewDoc: {content.count('previewDoc')}")
print(f"DocumentPreviewModal: {content.count('DocumentPreviewModal')}")
print(f"FloatingChatButton: {content.count('FloatingChatButton')}")
print(f"ChatPanel: {content.count('ChatPanel')}")
print(f'tab === "chat": {content.count(\'tab === "chat"\')}')
