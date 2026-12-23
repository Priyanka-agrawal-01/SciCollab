// Hide the username and password in a MongoDB connection string before printing it
export const maskMongoUri = (uri = '') => uri.replace(/^(mongodb(?:\+srv)?:\/\/)?.*@/s, '$1***@');
