export function visitorQr(visit) {
  return JSON.stringify({
    type: "kakushin-visitor", version: 1, code: visit.code,
    name: visit.name, selections: visit.selections
  });
}

export function visitorQrCode(text) {
  try {
    const data = JSON.parse(text);
    if (data && data.type === "kakushin-visitor" && data.version === 1 && typeof data.code === "string") {
      return data.code;
    }
  } catch {
    return "";
  }
  return "";
}
