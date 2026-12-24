import { X } from 'lucide-react';

/**
 * Small card beside the toolbar with the settings or instructions of one tool
 */
const ToolCard = ({ title, onClose, children }) => (
  <section aria-label={title} className="shrink-0 border-t border-line bg-white px-4 py-3 md:p-4 md:pointer-events-auto md:rounded-2xl md:border-0 md:shadow-float">
    <div className="mb-1.5 flex items-center justify-between gap-2">
      <h2 className="truncate text-lg">{title}</h2>
      <button onClick={onClose} title="Close" aria-label={`Close ${title}`} className="btn-icon -my-2 -mr-2 text-muted">
        <X className="h-5 w-5" />
      </button>
    </div>
    {children}
  </section>
);

export default ToolCard;
