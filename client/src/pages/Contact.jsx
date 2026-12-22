import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { resolveApiUrl } from '../utils/apiBaseUrl';

export default function ContactPage() {
  const [searchParams] = useSearchParams();
  const bookingId = searchParams.get('bookingId') || '';
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    message: /^[a-f\d]{24}$/i.test(bookingId) ? `I need help with booking ${bookingId}.\n\n` : '',
  });

  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Handle input change
  const handleChange = (e) => {
    const { id, value } = e.target;
    setFormData({ ...formData, [id]: value });
  };

  // Handle form submission
  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const response = await fetch(resolveApiUrl('/api/contact'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'We could not send your message. Please try again.');
      setSubmitted(true);
      setFormData({ name: '', email: '', message: '' });
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="p-4 max-w-4xl mx-auto">
      <h1 className="text-3xl font-bold text-center mb-6">Contact Us</h1>

      <div className="flex flex-col md:flex-row gap-6">
        {/* Contact Details */}
        <div className="flex-1 p-4 bg-gray-100 dark:bg-gray-800 rounded-lg shadow-md">
          <h2 className="text-2xl font-semibold mb-4">Our Contact Details</h2>
          <p className="text-lg mb-2">
            <strong>Business:</strong> LoopOut
          </p>
          <p className="text-lg mb-2">
            <strong>Location:</strong> Polokwane
          </p>
          <p className="text-lg mb-2">
            <strong>Phone:</strong>{' '}
            <a href="tel:0838949697" className="text-blue-600">
              083 894 9697
            </a>
          </p>
          <p className="text-lg">
            <strong>Email:</strong>{' '}
            <a href="mailto:support@loopOut.co.za" className="text-blue-600">
              support@loopOut.co.za
            </a>
          </p>
        </div>

        {/* Contact Form */}
        <div className="flex-1 p-4 bg-white dark:bg-gray-900 rounded-lg shadow-md">
          {submitted ? (
            <div className="text-center">
              <h2 className="text-2xl font-semibold text-green-500 mb-4">
                Thank You!
              </h2>
              <p className="text-lg">We’ll get back to you soon.</p>
            </div>
          ) : (
            <>
              <h2 className="text-2xl font-semibold mb-4">Send Us a Message</h2>
              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
                {/* Name */}
                <div>
                  <label htmlFor="name" className="block mb-1 font-medium">
                    Your Name
                  </label>
                  <input
                    type="text"
                    id="name"
                    placeholder="Enter your name"
                    value={formData.name}
                    onChange={handleChange}
                    className="w-full p-3 border rounded-lg"
                    required maxLength={100}
                  />
                </div>

                {/* Email */}
                <div>
                  <label htmlFor="email" className="block mb-1 font-medium">
                    Your Email
                  </label>
                  <input
                    type="email"
                    id="email"
                    placeholder="Enter your email"
                    value={formData.email}
                    onChange={handleChange}
                    className="w-full p-3 border rounded-lg"
                    required maxLength={254}
                  />
                </div>

                {/* Message */}
                <div>
                  <label htmlFor="message" className="block mb-1 font-medium">
                    Your Message
                  </label>
                  <textarea
                    id="message"
                    placeholder="Write your message here..."
                    value={formData.message}
                    onChange={handleChange}
                    className="w-full p-3 border rounded-lg h-32 resize-none"
                    required minLength={10} maxLength={5000}
                  ></textarea>
                </div>

                {/* Submit Button */}
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-blue-500 text-white font-semibold py-3 rounded-lg hover:bg-blue-600 transition disabled:cursor-wait disabled:opacity-60"
                >
                  {submitting ? 'Sending…' : 'Send Message'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
