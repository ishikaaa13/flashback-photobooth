import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    name: "FLASHBACK",
    status: "ready",
    photoStorage: "local-only",
    message: "The server is running. Photos are not uploaded."
  });
}
