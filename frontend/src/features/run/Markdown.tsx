import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

/** Safe Markdown rendering (no raw HTML) of the agent's answers, tables included. */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="markdown text-sm">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{children}</ReactMarkdown>
    </div>
  )
}
