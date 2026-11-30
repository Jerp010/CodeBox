import { Fragment } from 'react';
import type { ProgrammerPanelView } from './lobbyProtocol';

export function PanelEditor({
  panel,
  edits,
  readOnly,
  firstSlotRef,
  onChangeSlot,
}: {
  panel: ProgrammerPanelView;
  edits: Record<string, string>;
  readOnly: boolean;
  firstSlotRef: React.RefObject<HTMLInputElement | null>;
  onChangeSlot: (slotId: string, value: string) => void;
}) {
  const lines = panel.template.split('\n');
  let seenFirstSlot = false;

  return (
    <pre className="m-0 font-mono text-[14px] sm:text-[15px] leading-8 min-w-max">
      {lines.map((line, lineIndex) => {
        const parts = line.split(/(\[\[[^[\]]+\]\])/g);
        return (
          <div key={lineIndex} className="flex items-center whitespace-pre">
            <span
              aria-hidden="true"
              className="inline-block w-7 shrink-0 text-right pr-3 text-[#697252] select-none"
            >
              {lineIndex + 1}
            </span>
            <span>
              {parts.map((part, partIndex) => {
                const match = part.match(/^\[\[([^\]]+)\]\]$/);
                if (!match) return <Fragment key={partIndex}>{part}</Fragment>;
                const slotId = match[1];
                const slot = panel.slots.find((s) => s.slotId === slotId);
                if (!slot) return <Fragment key={partIndex}>{part}</Fragment>;
                const isFirst = !seenFirstSlot;
                seenFirstSlot = true;
                const value = edits[slotId] ?? slot.initialEdit;
                const widthCh = Math.max(4, Math.min(28, value.length + 2));
                return (
                  <input
                    key={slotId}
                    ref={isFirst ? firstSlotRef : undefined}
                    type="text"
                    aria-label={`Editable slot ${slotId}`}
                    data-testid={`slot-input-${slotId}`}
                    value={value}
                    readOnly={readOnly}
                    spellCheck={false}
                    autoCapitalize="off"
                    autoComplete="off"
                    style={{ width: `${widthCh}ch` }}
                    onChange={(event) => onChangeSlot(slotId, event.target.value)}
                    className={`inline-block mx-1 px-2 py-0.5 border-2 border-[#18241f] font-mono text-[14px] sm:text-[15px] font-bold text-center text-[#18241f] ${
                      readOnly ? 'bg-[#d0e7b6]' : 'bg-[#f7c37b] focus:bg-[#fffaf0]'
                    }`}
                  />
                );
              })}
            </span>
          </div>
        );
      })}
    </pre>
  );
}

