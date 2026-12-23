/** Conversation-node definition that renders our returned summary as an inline card. */
import { parseReturnSource } from './return-logic.js'

export const RETURN_NODE_KIND = 'handoff-return'

/**
 * Claims only appended user messages carrying our valid handoff-return source.
 * The exclusive claim suppresses the default context-injection row for this
 * event; every other user message keeps DSH's own projection.
 */
export function createHandoffReturnNodeDefinition() {
  return {
    kind: 'tab-workspace-handoff-return',
    target: 'chat',
    match: function (event) {
      if (!event || event.type !== 'user/message' || event.surfaceOp !== 'append') return null
      const parsed = parseReturnSource(event.data && event.data.source)
      return parsed ? { id: parsed.returnId, role: 'start', exclusive: true } : null
    },
    start: function (_context, match) {
      const event = match && match.event
      const parsed = event ? parseReturnSource(event.data && event.data.source) : null
      if (!parsed) return undefined
      return { ...parsed, seq: event.seq, time: event.time }
    },
    update: function (context) { return context.state },
    buildViewNode: function (context) {
      if (!context.state) return null
      return {
        key: context.key,
        kind: RETURN_NODE_KIND,
        id: context.id,
        target: 'chat',
        anchorSeq: context.state.seq - 0.1,
        location: context.start && context.start.location ? context.start.location : { kind: 'unresolved' },
        visibility: 'visible',
        data: { ...context.state },
      }
    },
  }
}
