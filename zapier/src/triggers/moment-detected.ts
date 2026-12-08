import {
  defineInputFields,
  defineTrigger,
  type WebhookTriggerPerform,
  type WebhookTriggerPerformList,
  type WebhookTriggerPerformSubscribe,
  type WebhookTriggerPerformUnsubscribe,
  type ZObject,
} from "zapier-platform-core";
import {
  type Conversation,
  createDestination,
  deleteDestination,
  listConversations,
  listCustomMoments,
  listMoments,
  type Moment,
} from "../api.js";
import sample from "./sample.js";

const BUILT_IN = [
  { id: "decision", label: "Decision" },
  { id: "request.do", label: "Action request" },
  { id: "work_item", label: "Work item" },
  { id: "next_steps", label: "Next steps" },
  { id: "request.find", label: "Find request" },
  { id: "question.open", label: "Open question" },
  { id: "question.directed", label: "Question for someone" },
  { id: "knowledge_gap", label: "Knowledge gap" },
  { id: "reference", label: "Reference" },
  { id: "ideas_wanted", label: "Ideas wanted" },
];

const NOT_SENDING = { draft: " (draft, not sending yet)", disabled: " (switched off)", live: "" };

/** The organization's own moments first, then the built-in ones. */
export async function getMomentChoices(z: ZObject) {
  const custom = await listCustomMoments(z);
  return {
    results: [
      ...custom.map(({ name, label, status }) => ({
        id: name,
        label: `${label}${NOT_SENDING[status]}`,
      })),
      ...BUILT_IN,
    ],
    paging_token: null,
  };
}

const inputFields = defineInputFields([
  {
    key: "moment_kinds",
    label: "Moments",
    type: "string",
    list: true,
    required: true,
    choices: { perform: getMomentChoices },
    helpText:
      "What has to happen in a call to start this Zap. Your own moments come first in the list. [See what each one means](https://docs.sparkle.ai/docs/concepts/moments).",
  },
  {
    key: "min_confidence",
    label: "Minimum confidence",
    type: "number",
    required: false,
    placeholder: "0.8",
    helpText:
      "How sure Sparkle has to be that the moment happened, from 0 to 1. A higher number starts the Zap less often, with fewer mistakes. Leave empty to get every moment.",
  },
  {
    key: "include_imports",
    label: "Include imported calls",
    type: "boolean",
    required: false,
    default: "false",
    helpText:
      "Also start this Zap for past calls you import into Sparkle. One import can start it many times.",
  },
]);

/** An empty field is 0, which takes every moment. The Zap editor doesn't limit what can be typed. */
function confidenceOf(z: ZObject, value: number | undefined): number {
  const confidence = Number(value || 0);
  if (confidence >= 0 && confidence <= 1) return confidence;
  throw new z.errors.Error("Minimum confidence goes from 0 to 1. For 80%, enter 0.8.");
}

export const performSubscribe = (async (z, { inputData, targetUrl }) => {
  const { id } = await createDestination(z, {
    name: `Zapier: ${inputData.moment_kinds.join(", ")}`.slice(0, 100),
    url: targetUrl ?? "",
    moment_kinds: inputData.moment_kinds,
    min_confidence: confidenceOf(z, inputData.min_confidence),
    include_imports: inputData.include_imports === true,
  });
  return { id };
}) satisfies WebhookTriggerPerformSubscribe<typeof inputFields>;

export const performUnsubscribe = (async (z, { subscribeData }) => {
  if (subscribeData) await deleteDestination(z, subscribeData.id);
  return {};
}) satisfies WebhookTriggerPerformUnsubscribe<typeof inputFields>;

// Zapier doesn't drop repeated hooks, so a moment Sparkle sends again starts the Zap again. Its event
// ID is the same each time.
export const perform = (async (_z, { cleanedRequest }) => {
  const { querystring: _querystring, ...event } = cleanedRequest;
  return event.type === "moment.detected" ? [event] : [];
}) satisfies WebhookTriggerPerform<typeof inputFields>;

/**
 * Recent moments that match the Zap's settings, so the editor offers the metadata the user's own calls
 * carry; the invented sample when there are none.
 */
export const performList = (async (z, { inputData }) => {
  const kinds = inputData.moment_kinds ?? [];
  const minConfidence = confidenceOf(z, inputData.min_confidence);
  const conversations = (await listConversations(z)).filter(
    ({ origin, moments_by_kind }) =>
      (inputData.include_imports === true || origin !== "import") &&
      kinds.some((kind) => moments_by_kind[kind])
  );
  // Three, to stay well within the time Zapier gives a test.
  for (const conversation of conversations.slice(0, 3)) {
    const moments = (await listMoments(z, conversation.id)).filter(
      ({ kind, confidence }) => kinds.includes(kind) && confidence >= minConfidence
    );
    if (moments.length > 0) {
      return moments
        .slice(-3)
        .toReversed()
        .map((moment) => asEvent(moment, conversation));
    }
  }
  return [sample];
}) satisfies WebhookTriggerPerformList<typeof inputFields>;

/**
 * The event a listed moment was sent in, except its ID, which the API doesn't list. Nor does it list the
 * call's link, which is built here the way Sparkle builds it.
 */
function asEvent(moment: Moment, conversation: Conversation) {
  const { id, organization_id, title, metadata, environment } = conversation;
  const url = `https://app.sparkle.ai/conversations/${id}?organization=${organization_id}`;
  return {
    id: moment.id.replace("mom_", "evt_"),
    object: "event",
    type: "moment.detected",
    livemode: environment === "live",
    created_at: moment.created_at,
    data: { ...moment, conversation: { title, metadata, url } },
  };
}

export default defineTrigger({
  key: "moment_detected",
  noun: "Moment",
  display: {
    label: "Moment Detected",
    description:
      "Triggers when a moment you choose happens in a call, such as a decision or a request.",
  },
  operation: {
    type: "hook",
    inputFields,
    performSubscribe,
    performUnsubscribe,
    perform,
    performList,
    sample,
    outputFields: [
      { key: "id", label: "Event ID", type: "string" },
      { key: "object", label: "Object", type: "string" },
      { key: "type", label: "Event type", type: "string" },
      { key: "livemode", label: "Live call", type: "boolean" },
      { key: "created_at", label: "Sent at", type: "datetime" },
      { key: "data__id", label: "Moment ID", type: "string" },
      { key: "data__kind", label: "Moment", type: "string" },
      { key: "data__title", label: "Summary", type: "string" },
      { key: "data__text", label: "What was said", type: "string" },
      { key: "data__speaker__key", label: "Speaker ID", type: "string" },
      { key: "data__speaker__name", label: "Speaker name", type: "string" },
      { key: "data__at", label: "Time into the call (seconds)", type: "number" },
      { key: "data__confidence", label: "Confidence (0 to 1)", type: "number" },
      { key: "data__created_at", label: "Detected at", type: "datetime" },
      { key: "data__conversation_id", label: "Call ID", type: "string" },
      { key: "data__conversation__title", label: "Call title", type: "string" },
      { key: "data__conversation__url", label: "Link to the call", type: "string" },
      { key: "data__settled_ms", label: "Wait before sending (milliseconds)", type: "integer" },
    ],
  },
});
