import { NextResponse } from "next/server";
import { currentUser, publicUser } from "@/lib/auth";
import { getSignupBonusPoints } from "@/lib/store";

export async function GET() {
  const user = await currentUser();
  return NextResponse.json({
    user: user ? publicUser(user) : null,
    signupBonus: await getSignupBonusPoints(),
  });
}
