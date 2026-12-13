import type { Metadata } from "next";
import { FeedbackForm } from "./FeedbackForm";

export const metadata: Metadata = {
  title: "Send feedback",
  description: "Tell us what broke, what's confusing, or what Penny should do next. No account needed.",
};

export default function FeedbackPage() {
  return (
    <div className="page fb-page">
      <div className="fb-head">
        <h1>Send feedback</h1>
        <p>
          Something broke, something was confusing, or there&apos;s a thing you wish Penny did. No account needed. Your message becomes a
          public GitHub issue, so you can follow what happens to it.
        </p>
      </div>
      <FeedbackForm />
    </div>
  );
}
