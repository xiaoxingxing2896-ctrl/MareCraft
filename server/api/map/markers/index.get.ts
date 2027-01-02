export default defineEventHandler(event => listMarkers(worldName(getQuery(event).world), currentUser(event)))
