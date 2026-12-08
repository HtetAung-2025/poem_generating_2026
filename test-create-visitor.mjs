import { randomBytes } from "crypto";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const generateCode = () => {
  const bytes = randomBytes(8);
  return Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join("");
};

const code = "0EXF9OJ7449F"; // Use existing code from database
const testCode = generateCode();

console.log("Test visitor code:", testCode);
console.log("Creating test data...");

const testData = {
  id: "test-" + Date.now(),
  code: code,
  creation_key: "test-key-" + Date.now(),
  visitor_name: "テストユーザー",
  selections: JSON.stringify({
    motivation: "inquiry",
    interest: "people",
    action: "intuitive",
    quality: "ideas"
  }),
  revision: 0
};

console.log("Insert this into visitor_ID table:");
console.log(testData);
