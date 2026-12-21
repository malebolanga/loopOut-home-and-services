import { jsPDF } from 'jspdf';
import { formatShuttleArrival } from './shuttleArrivalEstimate';

const formatDepartureDate = (value) => value && Number.isFinite(new Date(value).getTime())
  ? new Date(value).toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  : 'Date to be confirmed';

export const downloadShuttleTicketPdf = (booking, shuttle, qrDataUrl) => {
  if (!booking?.ticketCode) throw new Error('This booking does not have a ticket code yet.');
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  pdf.setFillColor(15, 118, 110);
  pdf.rect(0, 0, 210, 39, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(21);
  pdf.text('LoopOut', 15, 17);
  pdf.setFontSize(11);
  pdf.text('SHUTTLE BOARDING PASS', 15, 29);

  pdf.setTextColor(20, 45, 45);
  pdf.setFontSize(9);
  pdf.text('TICKET CODE', 15, 52);
  pdf.setFont('courier', 'bold');
  pdf.setFontSize(17);
  pdf.text(String(booking.ticketCode), 15, 62);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.text('Scan this code or show the ticket code to the driver.', 15, 69);
  if (qrDataUrl) pdf.addImage(qrDataUrl, 'PNG', 151, 44, 44, 44);

  const passengerCount = Number(booking.seatsBooked) || 1;
  const paymentState = booking.paymentStatus === 'paid' || ['paid', 'completed'].includes(booking.status)
    ? 'Paid'
    : booking.paymentStatus || booking.status || 'Not confirmed';
  const fields = [
    ['Passenger', booking.passengerName || 'Passenger'],
    ...(booking.passengerNames?.length > 1 ? [['Passenger names', booking.passengerNames.join(', ')]] : []),
    ['Route', `${shuttle.originCity || 'Origin'} to ${booking.destinationStop || shuttle.destinationCity || 'Destination'}`],
    ['Departure', `${formatDepartureDate(shuttle.departureDate)} - ${shuttle.departureTime || 'Time to be confirmed'}`],
    ['Estimated arrival', formatShuttleArrival(shuttle.estimatedArrival)],
    ['Pickup', booking.pickupLocation || shuttle.pickupStation || 'Pickup to be confirmed'],
    ['Drop-off', booking.dropoffLocation || shuttle.dropoffStation || 'Drop-off to be confirmed'],
    ['Passengers', `${passengerCount} passenger${passengerCount === 1 ? '' : 's'}${booking.seatNumbers?.length ? ` - seat ${booking.seatNumbers.join(', ')}` : ''}`],
    ['Baggage', `${passengerCount} included bag${passengerCount === 1 ? '' : 's'} - ${Number(booking.extraBagsCount) || 0} extra bag(s) - R${Number(booking.luggageCharge || 0).toFixed(2)} extra baggage charge`],
    ['Payment', `R${Number(booking.totalPrice || 0).toFixed(2)} - ${paymentState}${booking.paymentMethod ? ` - ${booking.paymentMethod}` : ''}`],
    ['Vehicle', [shuttle.carType, shuttle.plateNumber ? `Plate ${shuttle.plateNumber}` : ''].filter(Boolean).join(' - ') || 'Vehicle details in LoopOut'],
  ];

  let y = 100;
  fields.forEach(([label, value]) => {
    const lines = pdf.splitTextToSize(String(value), 176);
    const fieldHeight = 13 + Math.max(0, lines.length - 1) * 4;
    if (y + fieldHeight > 267) {
      pdf.addPage();
      y = 20;
    }
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);
    pdf.setTextColor(15, 118, 110);
    pdf.text(label.toUpperCase(), 15, y);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    pdf.setTextColor(35, 45, 55);
    pdf.text(lines, 15, y + 6);
    y += fieldHeight;
  });

  pdf.setDrawColor(210, 220, 220);
  pdf.line(15, 274, 195, 274);
  pdf.setFontSize(8);
  pdf.setTextColor(95, 105, 115);
  pdf.text('Keep this pass available and show the QR code or ticket code when boarding.', 15, 281);
  pdf.save(`LoopOut-Shuttle-${String(booking.ticketCode).replace(/[^A-Z0-9-]/gi, '-')}.pdf`);
};
