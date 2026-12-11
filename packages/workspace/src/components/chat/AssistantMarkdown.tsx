import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

export const AssistantMarkdown: React.FC<{ text: string }> = ({ text }) => (
  <div className="prompt-chat-markdown text-sm leading-6 text-gray-100">
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      disallowedElements={['img']}
      components={{
        a: ({ children, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" className="text-cyan-200 underline decoration-cyan-200/40 underline-offset-2">{children}</a>,
        code: ({ children, className, ...props }) => (
          <code {...props} className={`${className ?? ''} rounded bg-black/35 px-1 py-0.5 text-[0.85em] text-cyan-100`}>{children}</code>
        ),
        pre: ({ children }) => <pre className="my-3 overflow-x-auto rounded-md border border-white/10 bg-black/35 p-3 text-xs">{children}</pre>,
        ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5">{children}</ul>,
        ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5">{children}</ol>,
        p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
      }}
    >
      {text}
    </ReactMarkdown>
  </div>
);
