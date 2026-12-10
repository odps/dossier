// Job alert emails for the tests (Xperia fork), shaped like the ones the
// portals send (LinkedIn's and Indeed's after real ones, December 2026; the
// Spanish portals' as their pages lay jobs out), with made-up jobs,
// companies and people, and tracking values that mean nothing.

/** LinkedIn's alert: a logo link, the title link, then "Company · Place", with one-time sign-in tokens on every link. */
export const linkedinAlert = {
  from: "LinkedIn Job Alerts <jobalerts-noreply@linkedin.com>",
  subject: "«desarrollador»: Huerta Digital - Desarrollador Frontend y más",
  html: `<html><head><style>.font-bold{font-weight:700}</style></head><body>
<table><tr><td><h2>Tu alerta de empleo para desarrollador en Valencia</h2></td></tr>
<tr><td>
  <a href="https://www.linkedin.com/comm/jobs/view/4012345678/?trackingId=abc%3D%3D&amp;refId=xyz&amp;lipi=urn&amp;midToken=AQF1&amp;midSig=0x&amp;trk=eml-email_job_alert_digest_01&amp;otpToken=MTAwOTE"><img alt="Huerta Digital" src="https://media.licdn.com/logo.png"></a>
  <a class="font-bold text-md" href="https://www.linkedin.com/comm/jobs/view/4012345678/?trackingId=abc%3D%3D&amp;otpToken=MTAwOTE">Desarrollador Frontend</a>
  <p class="text-system-gray-100">Huerta Digital &middot; Valencia, Comunidad Valenciana, España (Híbrido)</p>
  <p>30.000 €-38.000 € / año</p>
  <p>Contratación activa</p>
</td></tr>
<tr><td>
  <a href="https://www.linkedin.com/comm/jobs/view/4012345679/?trackingId=def&amp;otpToken=MTAwOTI"><img alt="Albufera" src="https://media.licdn.com/logo2.png"></a>
  <a class="font-bold text-md" href="https://www.linkedin.com/comm/jobs/view/4012345679/?trackingId=def&amp;otpToken=MTAwOTI">Senior Backend Developer &amp;amp; Platform</a>
  <p class="text-system-gray-100">Albufera &middot; España (En remoto)</p>
</td></tr>
<tr><td><a href="https://www.linkedin.com/comm/jobs/search?keywords=desarrollador&amp;otpToken=X">Ver todos los empleos</a></td></tr>
<tr><td><a href="https://www.linkedin.com/comm/psettings/email-unsubscribe?otpToken=X">Darse de baja</a></td></tr>
</table></body></html>`,
};

/** The same alert's plain text, for when there's no HTML. */
export const linkedinAlertText = `Tu alerta de empleo para desarrollador en Valencia
2 nuevos empleos coinciden con tus preferencias.

Desarrollador Frontend
Huerta Digital
Valencia, Comunidad Valenciana, España
Contratación activa
Ver empleo: https://www.linkedin.com/comm/jobs/view/4012345678/?trackingId=abc&otpToken=MTAwOTE

---------------------------------------------------------

Senior Backend Developer
Albufera
España
Ver empleo: https://www.linkedin.com/comm/jobs/view/4012345679/?trackingId=def&otpToken=MTAwOTI
`;

/** Indeed's alert from es.indeed.com: a title link, then the company, the place and the pay; a sponsored job through an ad link. */
export const indeedAlert = {
  from: "Indeed <donotreply@jobalert.indeed.com>",
  subject: "Desarrollador Java en Naranjo Software. 3 empleos más de java en Valencia",
  html: `<html><body>
<a href="https://cts.indeed.com/v3/H4sIAAAAAAAA_menu">Buscar empleos</a>
<a href="https://cts.indeed.com/v3/H4sIAAAAAAAA_signin">Iniciar sesión</a>
<h1>3 nuevos empleos de java en Valencia</h1>
<table>
<tr><td><h2><a class="strong-text-link" href="https://es.indeed.com/rc/clk/dl?jk=0123456789abcdef&amp;from=ja&amp;qd=x&amp;rd=y&amp;tk=z&amp;alid=w">Desarrollador Java</a></h2>
<p>Naranjo Software</p><p>Paterna, Valencia provincia</p><p>Desde 32.000 € al año</p><p>Solicitud sencilla</p><p>Hace 1 día</p></td></tr>
<tr><td><h2><a class="strong-text-link" href="https://es.indeed.com/pagead/clk/dl?mo=r&amp;ad=-6NYlbfkN0BaJ-ad">Programador/a Java Junior</a></h2>
<p>Huerta Digital</p><p>Valencia, Valencia provincia</p><p>Recién publicado</p></td></tr>
</table>
<a href="https://es.indeed.com/jobs?q=java&amp;l=Valencia">Ver todos los empleos</a>
<a href="https://subscriptions.indeed.com/alerts?unsub=1">Darse de baja</a>
</body></html>`,
};

/** InfoJobs' alert, as its offer pages lay a job out: the title link, the company, the place; one with only a "Ver oferta" button. */
export const infojobsAlert = {
  from: "InfoJobs <alertas@push.infojobs.net>",
  subject: "Nuevas ofertas para tu alerta «programador»",
  html: `<html><body><table>
<tr><td><a href="https://www.infojobs.net/valencia/programador-php-laravel/of-i0a1b2c3d4e5f60718293a4b5c6d7e8?applicationOrigin=alertas&amp;utm_source=alert"><b>Programador PHP Laravel</b></a><br>Albufera Tech<br>Valencia · Presencial</td></tr>
<tr><td>Nueva oferta en Paterna <a href="https://www.infojobs.net/paterna/analista-programador-net/of-ifedcba9876543210fedcba98765432?utm_source=alert">Ver oferta</a></td></tr>
</table></body></html>`,
};

/** Tecnoempleo's alert, as its listings lay a job out: the title link, then the company and the place. */
export const tecnoempleoAlert = {
  from: "Tecnoempleo <alertas@tecnoempleo.com>",
  subject: "Tecnoempleo: 2 nuevas ofertas para «java valencia»",
  html: `<html><body>
<p><a href="https://www.tecnoempleo.com/desarrollador-java-spring-naranjo-software/java-spring-boot/rf-a1b2c3d4e5f6a7b8c9d0?utm_source=alertas">Desarrollador Java Spring</a></p>
<p>Naranjo Software</p><p>Valencia (Híbrido)</p>
<p><a href="https://www.google.com/url?q=https%3A%2F%2Fwww.tecnoempleo.com%2Fingeniero-devops-albufera%2Fkubernetes-aws%2Frf-0f1e2d3c4b5a69788796%3Futm_source%3Dalertas&amp;sa=D">Ingeniero DevOps</a></p>
<p>Albufera</p><p>100% remoto</p>
</body></html>`,
};

/** Glassdoor's classic alert: one link around each whole card (company, rating, title, place, badges). */
export const glassdoorAlert = {
  from: "Glassdoor Jobs <noreply@glassdoor.com>",
  subject: "Albufera, Naranjo Software y otras empresas contratan en Valencia. Solicita ya.",
  html: `<html><body>
<p>Tus ofertas de empleo para el 9 de diciembre de 2026</p>
<a href="https://www.glassdoor.es/partner/jobListing.htm?pos=101&amp;ao=1&amp;guid=0000&amp;src=GD_JOB_AD&amp;t=JA&amp;jobListingId=1009000000001&amp;jrtk=x&amp;utm_source=jobalert"><table><tr><td>Albufera</td></tr><tr><td>4,2 ★</td></tr><tr><td>Diseñador/a de producto</td></tr><tr><td>Valencia</td></tr><tr><td>Solicitud sencilla</td></tr></table></a>
<a href="https://www.glassdoor.es/Community/post/123">Lee lo que dice la comunidad</a>
</body></html>`,
};

/** Mail from the same portals that isn't an alert. */
export const applicationSent = {
  from: "LinkedIn <jobs-noreply@linkedin.com>",
  subject: "Pat, tu solicitud se ha enviado a Huerta Digital",
  html: `<a href="https://www.linkedin.com/comm/jobs/view/4012345678/">Desarrollador Frontend</a>`,
};
