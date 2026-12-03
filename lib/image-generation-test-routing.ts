export function isLocalFreeRoutingTestUser(userUuid: string) {
  if (process.env.NODE_ENV !== "development") return false;
  return (process.env.IMAGE_ROUTING_FREE_TEST_USER_UUIDS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .includes(userUuid);
}
