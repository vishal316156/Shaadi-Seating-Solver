// Plan persistence model: uses Amazon DynamoDB in AWS, or in-memory store locally.
const memoryStore = new Map();
const TABLE_NAME = process.env.PLANS_TABLE || "";

let docClientPromise = null;

async function getDocClient() {
  if (!TABLE_NAME) return null;
  if (!docClientPromise) {
    docClientPromise = (async () => {
      const { DynamoDBClient } = await import("@aws-sdk/client-dynamodb");
      const { DynamoDBDocumentClient } = await import("@aws-sdk/lib-dynamodb");
      return DynamoDBDocumentClient.from(new DynamoDBClient({}));
    })();
  }
  return docClientPromise;
}

export async function getPlan(planId = "default-shaadi") {
  const docClient = await getDocClient();
  if (docClient) {
    const { GetCommand } = await import("@aws-sdk/lib-dynamodb");
    const res = await docClient.send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: { planId },
      })
    );
    return res.Item?.state || null;
  }
  return memoryStore.get(planId) || null;
}

export async function savePlan(planId = "default-shaadi", state) {
  const docClient = await getDocClient();
  if (docClient) {
    const { PutCommand } = await import("@aws-sdk/lib-dynamodb");
    await docClient.send(
      new PutCommand({
        TableName: TABLE_NAME,
        Item: {
          planId,
          updatedAt: new Date().toISOString(),
          state,
        },
      })
    );
    return state;
  }
  memoryStore.set(planId, state);
  return state;
}
