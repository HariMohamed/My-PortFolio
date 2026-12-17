import { useRef, useState } from "react";
import { Download, Github, Linkedin, Mail, Phone } from "lucide-react";
import { profile } from "../data/profile";
import MotionWrapper from "./MotionWrapper";

const WEB3FORMS_ENDPOINT = "https://api.web3forms.com/submit";
const MAX_LENGTHS = { name: 120, email: 254, subject: 160, message: 5000 };

export default function Contact() {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [status, setStatus] = useState({ type: "", message: "" });
  const [honeypot, setHoneypot] = useState("");
  const submissionInProgress = useRef(false);
  const formRef = useRef(null);

  async function handleSubmit(event) {
    event.preventDefault();

    if (submissionInProgress.current) return;

    const form = event.currentTarget;
    const requiredNames = ["name", "email", "subject", "message"];
    const emptyField = requiredNames
      .map((name) => form.elements.namedItem(name))
      .find((field) => !field.value.trim());

    if (emptyField) {
      emptyField.setCustomValidity("Please complete this field.");
      emptyField.reportValidity();
      setStatus({ type: "error", message: "Please complete all required fields." });
      return;
    }

    if (honeypot) {
      setStatus({ type: "error", message: "We couldn't send your message. Please try again." });
      return;
    }

    const accessKey = import.meta.env.VITE_WEB3FORMS_ACCESS_KEY?.trim();

    if (!accessKey) {
      setStatus({
        type: "error",
        message: "The contact form is not configured yet. Please use one of the direct contact links.",
      });
      return;
    }

    submissionInProgress.current = true;
    setIsSubmitting(true);
    setStatus({ type: "pending", message: "Sending your message…" });

    const formData = new FormData(form);
    const payload = Object.fromEntries(formData.entries());
    payload.access_key = accessKey;
    payload.submission_source = "human";

    try {
      const response = await fetch(WEB3FORMS_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();

      if (!response.ok || result?.success !== true) {
        throw new Error("Web3Forms did not confirm delivery.");
      }

      formRef.current?.reset();
      setHoneypot("");
      setStatus({ type: "success", message: "Your message was sent successfully. Thank you for reaching out." });
    } catch {
      setStatus({ type: "error", message: "We couldn't send your message. Please try again or use a direct contact link." });
    } finally {
      submissionInProgress.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <section id="contact" className="section-shell section-band" aria-labelledby="contact-heading">
      <div className="contact-grid">
        <MotionWrapper className="contact-copy">
          <div className="contact-intro">
            <h2 id="contact-heading">Contact</h2>
            <p>
              Available for full-stack development, AI integration, and automation opportunities. Have a role,
              project, or collaboration in mind? Send a message.
            </p>
          </div>

          <nav className="contact-actions" aria-label="Direct contact links">
            <a className="contact-action" href={profile.socials.email}>
              <Mail aria-hidden="true" />
              Email
            </a>
            <a className="contact-action" href={`tel:${profile.phone.replace(/\s/g, "")}`}>
              <Phone aria-hidden="true" />
              Phone
            </a>
            <a className="contact-action" href={profile.socials.linkedin} target="_blank" rel="noopener noreferrer">
              <Linkedin aria-hidden="true" />
              LinkedIn
            </a>
            <a className="contact-action" href={profile.socials.github} target="_blank" rel="noopener noreferrer">
              <Github aria-hidden="true" />
              GitHub
            </a>
            <a className="contact-action" href={profile.cv.english} download>
              <Download aria-hidden="true" />
              Download CV
            </a>
          </nav>
        </MotionWrapper>

        <MotionWrapper className="contact-form-shell">
          <form
            ref={formRef}
            className="contact-form"
            onSubmit={handleSubmit}
            onChange={(event) => event.target.setCustomValidity?.("")}
            aria-busy={isSubmitting}
            aria-label="Contact message"
          >
            <div className="contact-form-field">
              <label htmlFor="contact-name">Name</label>
              <input id="contact-name" name="name" type="text" autoComplete="name" maxLength={MAX_LENGTHS.name} required />
            </div>
            <div className="contact-form-field">
              <label htmlFor="contact-email">Email</label>
              <input id="contact-email" name="email" type="email" autoComplete="email" maxLength={MAX_LENGTHS.email} required />
            </div>
            <div className="contact-form-field">
              <label htmlFor="contact-subject">Subject</label>
              <input id="contact-subject" name="subject" type="text" maxLength={MAX_LENGTHS.subject} required />
            </div>
            <div className="contact-form-field">
              <label htmlFor="contact-message">Message</label>
              <textarea id="contact-message" name="message" rows="6" maxLength={MAX_LENGTHS.message} required />
            </div>

            <input type="hidden" name="submission_source" value="human" readOnly />

            <div className="contact-honeypot" aria-hidden="true">
              <label htmlFor="contact-website">Leave this field blank</label>
              <input
                id="contact-website"
                name="botcheck"
                type="text"
                value={honeypot}
                onChange={(event) => setHoneypot(event.target.value)}
                autoComplete="off"
                tabIndex={-1}
              />
            </div>

            <button className="btn btn-primary contact-submit" type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Sending…" : "Send Message"}
            </button>

            <p
              className={`contact-form-status${status.type ? ` is-${status.type}` : ""}`}
              role={status.type === "error" ? "alert" : "status"}
              aria-live={status.type === "error" ? "assertive" : "polite"}
              aria-atomic="true"
            >
              {status.message}
            </p>
            <p className="contact-privacy-notice">
              Your message is processed by Web3Forms before delivery to my inbox.
            </p>
          </form>
        </MotionWrapper>
      </div>
    </section>
  );
}
