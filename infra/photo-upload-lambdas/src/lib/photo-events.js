/**
 * Ask the enricher to add tags and a place to a photo.
 */

const { EventBridgeClient, PutEventsCommand } = require('@aws-sdk/client-eventbridge');

const BUS = process.env.PHOTO_EVENT_BUS || 'photo-bus';
const eb = new EventBridgeClient({});

async function emitPhotoPendingEnrichment(photoId) {
  const res = await eb.send(
    new PutEventsCommand({
      Entries: [
        {
          EventBusName: BUS,
          Source: 'micahwalter.photos',
          DetailType: 'PhotoPendingEnrichment',
          Detail: JSON.stringify({ photoId: String(photoId) }),
        },
      ],
    }),
  );
  if (res.FailedEntryCount) {
    throw new Error(`PhotoPendingEnrichment: ${res.Entries?.[0]?.ErrorMessage || 'PutEvents failed'}`);
  }
}

module.exports = { emitPhotoPendingEnrichment };
