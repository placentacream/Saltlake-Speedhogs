// The custom course is first, so Enter still selects a complete race.
// The two original courses stay available in every edition.
export function addCourse({ course, rider, bike, poster }) {
  const list = document.querySelector('.tracks');
  const button = list.querySelector('button').cloneNode(true);
  button.dataset.route = 'custom';
  const art = button.querySelector('.poster');
  art.removeAttribute('id');
  if (poster) art.style.backgroundImage = 'url("' + poster + '")';
  const title = button.querySelector('strong');
  title.textContent = course.name;
  title.nextElementSibling.textContent =
    course.distance < 1000 ? course.distance + ' m' : course.distance / 1000 + ' km';
  const crew = [rider.name, bike.name].filter(Boolean);
  button.querySelector('p').textContent = crew.length ? crew.join(' · ') : 'Custom course';
  list.prepend(button);
  document.getElementById('courses').classList.add('expanded');
}
