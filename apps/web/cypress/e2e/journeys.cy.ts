const signIn = (who: string) => {
  cy.task<string>('cookie', who).then((value) => {
    cy.setCookie('better-auth.session_token', value, { sameSite: 'lax' });
  });
};
const fold = (title: string) => cy.contains('details', title);
const openFold = (title: string) => {
  fold(title).then(($el) => {
    if (!$el.prop('open')) cy.wrap($el).children('summary').click();
  });
  return fold(title);
};
const inDays = (days: number) => {
  const manila = new Date(Date.now() + (8 + days * 24) * 3_600_000);
  return manila.toISOString().slice(0, 10);
};

beforeEach(() => {
  cy.task('seed');
});

it('sends people who aren’t signed in to the sign-in page', () => {
  cy.visit('/');
  cy.location('pathname').should('eq', '/sign-in');
  cy.contains('button', 'Continue with Google').should('be.visible');
});

it('skips the sign-in page for people who are already signed in', () => {
  signIn('ana');
  cy.visit('/sign-in');
  cy.location('pathname').should('eq', '/');
  cy.contains('h1', 'Your commitments');
});

it('is dark unless someone chooses light, and remembers that', () => {
  signIn('boss');
  cy.viewport(1280, 800);
  cy.visit('/');
  cy.get('html').should('have.class', 'dark');
  cy.contains('button', 'Billie Santos').click();
  cy.contains('Use light mode').click();
  cy.reload();
  cy.contains('What needs attention');
  cy.get('html').should('have.class', 'light');
});

it('keeps the frame and header still while the content scrolls', () => {
  signIn('boss');
  cy.viewport(1280, 600);
  cy.visit('/admin');
  cy.contains('summary', 'Logan Tan'); // The page is short until the people have loaded.
  cy.contains('summary', 'Set up the next officer year').scrollIntoView().should('be.visible');
  cy.contains('h1', 'Admin').should(($h1) => {
    expect($h1[0]?.getBoundingClientRect().bottom).to.be.lessThan(0);
  });
  cy.window().its('scrollY').should('eq', 0);
  cy.get('main > header').should(($header) => {
    expect($header[0]?.getBoundingClientRect().top).to.eq(8);
  });
  cy.contains('nav a', 'Projects').click();
  cy.contains('h1', 'Projects').should('be.visible');
});

it('filters what needs attention, and keeps the filter in the address', () => {
  signIn('boss');
  cy.viewport(1280, 800);
  cy.visit('/');
  cy.contains('nav a', 'Blocked').click();
  cy.location('search').should('eq', '?show=blocked');
  cy.get('tbody tr').should('have.length', 1).and('contain', 'Students can browse courses');
  cy.visit('/?show=nonsense');
  cy.get('tbody tr').should('have.length', 5);
});

it('takes work from an offer to done', () => {
  signIn('lead');
  cy.visit('/projects/study-hub');
  openFold('Add a deliverable').within(() => {
    cy.contains('button', 'Ask them').click();
    cy.contains('Say what will be finished.').should('be.visible');
    cy.contains('label', 'What will people')
      .invoke('attr', 'for')
      .then((id) => cy.get(`[id="${id}"]`).type('Students can save resources'));
    cy.contains('label', 'Owner')
      .invoke('attr', 'for')
      .then((id) => cy.get(`[id="${id}"]`).select('Bo Lim'));
    cy.contains('label', 'Head')
      .invoke('attr', 'for')
      .then((id) => cy.get(`[id="${id}"]`).select('Harper Reyes'));
    cy.contains('label', 'Due date')
      .invoke('attr', 'for')
      .then((id) => cy.get(`[id="${id}"]`).type(inDays(10)));
    cy.contains('button', 'Ask them').click();
    cy.contains('They’ll be asked to accept it');
  });

  signIn('ben');
  cy.visit('/');
  cy.contains('a', 'Students can save resources').click();
  cy.contains('button', 'I’ll do it').click();
  openFold('Post this week’s update').within(() => {
    cy.contains('label', 'finished and ready').click();
    cy.contains('button', 'Post update').click();
  });
  cy.contains('Ready to check').should('be.visible');

  signIn('lead');
  cy.visit('/');
  cy.contains('a', 'Students can save resources').click();
  cy.contains('button', 'It works').click();
  cy.contains('span', 'Done').should('be.visible');
});

it('adds a new story from GitHub once, with its issues linked', () => {
  signIn('lead');
  cy.visit('/projects/study-hub');
  cy.contains('section', 'New stories on GitHub (1)').within(() => {
    cy.contains('sample-api#1');
    cy.contains('sample-web#2');
    openFold('Add to the dashboard').within(() => {
      cy.get('input').first().should('have.value', 'Students can report a problem');
      cy.get('select').eq(0).select('Bo Lim');
      cy.get('select').eq(1).select('Harper Reyes');
      cy.get('input[type=date]').type(inDays(10));
      cy.contains('button', 'Ask them').click();
    });
  });
  cy.contains('New stories on GitHub').should('not.exist');
  cy.contains('a', 'Students can report a problem').click();
  cy.contains('h2', /^GitHub issues$/)
    .parent()
    .find('a')
    .should('have.length', 2);
});

it('moves a date with an extension, and explains when that isn’t allowed', () => {
  signIn('ana');
  cy.visit('/');
  cy.contains('a', 'Students can open a resource').click();
  openFold('Ask for more time').within(() => {
    cy.contains('2 extensions left');
    cy.get('input[name=newDate]').type(inDays(5));
    cy.get('input[name=reason]').type('Two midterms');
    cy.contains('button', 'Move my date').click();
  });
  cy.contains('Original date');
  cy.contains('Two midterms');
  fold('Ask for more time').contains('1 extension left');
});

it('lets the Project Manager decide on late work, and hides that it’s late from others', () => {
  signIn('cara');
  cy.visit('/projects/study-hub');
  cy.contains('li', 'Students can sign in').contains('In progress');
  cy.contains('Late').should('not.exist');

  signIn('lead');
  cy.visit('/');
  cy.contains('Waiting for Lane Cruz to decide');
  cy.contains('a', 'Students can sign in').click();
  openFold('Decide what happens next').within(() => {
    cy.get('select').first().select('Move the date');
    cy.get('input[name=dueOn]').type(inDays(7));
    cy.get('textarea[name=note]').type('Launch without password reset');
    cy.contains('button', 'Save decision').click();
  });
  cy.contains('Move the date: Launch without password reset');
  cy.contains('span', 'Late').should('not.exist');
});

it('lets a lead handle a follow-up, and the member give their side', () => {
  signIn('ana');
  cy.visit('/me');
  openFold('Add your side').within(() => {
    cy.get('textarea[name=response]').type('I told my lead in person');
    cy.contains('button', 'Save').click();
  });
  cy.contains('You said: I told my lead in person');

  signIn('lead');
  cy.visit('/follow-ups');
  cy.contains('Ari Mendoza said: I told my lead in person');
  openFold('Record what happened').within(() => {
    cy.get('select').select('They were stuck');
    cy.get('textarea').type('Needed help with Google sign-in');
    cy.contains('button', 'Save').click();
  });
  cy.contains('Nothing is waiting for you.');

  signIn('cara');
  cy.visit('/follow-ups');
  cy.contains('There are no follow-ups.');
});

it('starts a third project, and explains what another one is missing', () => {
  signIn('boss');
  cy.visit('/projects/campus-map');
  openFold('Choose the team').within(() => {
    cy.get('select[name=teamId]').select('Team 3');
    cy.get('select[name=leadId] option:selected').should('have.text', 'Lee Garcia');
    cy.get('select[name=techLeadId]').select('Lee Garcia');
    cy.get('select[name=headId]').select('Harper Reyes');
    cy.contains('button', 'Save team').click();
    cy.contains('Saved.');
  });
  openFold('Change the stage').within(() => {
    cy.get('select').select('Active');
    cy.get('input[name=reason]').type('Third project');
    cy.contains('button', 'Change stage').click();
  });
  cy.contains('Active · Team 3');
  cy.visit('/projects/club-site');
  openFold('Change the stage').within(() => {
    cy.get('select').select('Active');
    cy.get('input[name=reason]').type('Another one');
    cy.contains('button', 'Change stage').click();
    cy.get('[role=alert]').should('contain', 'Give this project a team');
  });
});

it('shows what a sprint missed, even after it moved to the next one', () => {
  signIn('lead');
  cy.visit('/projects/study-hub');
  const sprint = (title: string) => cy.contains('article h3', title).closest('article');
  sprint('Sprint 1').within(() => {
    cy.contains('The end date was moved.');
    cy.contains('li', 'Limit uploads to 10 MB')
      .should('contain', 'Ari Mendoza')
      .and('contain', 'Now in Sprint 2')
      .and('contain', 'Missed');
    cy.contains('li', 'Handle expired sign-ins').should('contain', 'Not moved to another sprint');
    cy.contains('li', 'Write the search endpoint').should('contain', 'Finished');
    cy.contains('li', 'Cache the course list').should('contain', 'Taken out');
    cy.contains('Add the course list endpoint').should('not.be.visible');
    cy.contains('1 finished or dropped issue').click();
    cy.contains('Add the course list endpoint').should('be.visible');
  });
  sprint('Sprint 2').contains('li', 'Limit uploads to 10 MB').should('contain', 'Carried over');
  cy.contains('summary', '2 open issues not in any sprint');

  // Everyone sees that it was missed, but only the people involved see whose it was.
  signIn('cara');
  cy.visit('/sprints');
  cy.contains('li', 'Missed').should('contain', '2');
  sprint('Sprint 1')
    .contains('li', 'Limit uploads to 10 MB')
    .should('contain', 'Assigned')
    .and('not.contain', 'Ari Mendoza');
});

it('warns when an active project has nothing in the shared sprint', () => {
  signIn('boss');
  cy.visit('/sprints');
  cy.contains('[role=status]', '1 active project has nothing in Sprint 2').within(() => {
    cy.contains('Study Hub').should('not.exist');
    cy.contains('a', 'Form Checker').click();
  });
  cy.location('pathname').should('eq', '/projects/form-checker');
  cy.contains('Nothing from this project is in Sprint 2, the sprint every team shares.');
  cy.contains('The last one, Upload sprint, ended');
  cy.visit('/projects/study-hub');
  cy.contains('article h3', 'Sprint 2');
  cy.contains('Nothing from this project').should('not.exist');
});

it('shows the division head which team is in trouble, and who acts next', () => {
  signIn('boss');
  cy.visit('/');
  const team = (name: string) => cy.contains('article h2', name).closest('article');
  team('Study Hub').within(() => {
    cy.contains('No story has been finished and checked since Sprint 1 started.');
    cy.contains('Harper Reyes acts next.'); // Two days on, it's the head's turn.
    cy.contains('li', 'Students can filter by course').should('contain', 'closed');
    cy.contains('1 merge to confirm');
    cy.contains('moved 1 time');
  });
  team('Form Checker').within(() => {
    cy.contains('Nothing is planned in Sprint 2.');
    cy.contains('Logan Tan acts next.');
    cy.contains('No launch date yet');
    cy.contains('a', 'Form Checker').click();
  });
  cy.location('pathname').should('eq', '/projects/form-checker');

  signIn('lead');
  cy.visit('/');
  team('Study Hub');
  cy.contains('article h2', 'Form Checker').should('not.exist');
  signIn('ana');
  cy.visit('/');
  cy.contains('h1', 'Your commitments');
  cy.contains('article h2', 'Study Hub').should('not.exist');
});

it('asks whether a merge to main is live, and remembers the answer', () => {
  signIn('ana');
  cy.visit('/projects/study-hub');
  cy.contains('1 pull request merged to main. Is it live?');
  cy.contains('The Project Manager or Tech Lead confirms this.');

  signIn('tech');
  cy.visit('/projects/study-hub');
  // The page has another form with a “Live site” field, so this stays inside the question's.
  cy.contains('button', 'Save answer')
    .closest('form')
    .within(() => {
      cy.contains('button', 'Save answer').click();
      cy.get('input[name=liveUrl]').then(($el) => {
        expect(($el[0] as HTMLInputElement).validity.valueMissing).to.eq(true);
      });
      cy.contains('label', 'No, nothing new went live').click();
      cy.get('input[name=liveUrl]').should('not.exist');
      cy.contains('label', 'Yes, I opened it').click();
      cy.get('input[name=liveUrl]').type('https://study.example.com');
      cy.contains('button', 'Save answer').click();
    });
  cy.contains('Is it live?').should('not.exist');
  cy.contains('dt', 'Launch').parent().should('contain', 'Live');
  cy.contains('a', 'Live site').should('have.attr', 'href', 'https://study.example.com');
});

it('lets a team set its launch date once, and only their head move it', () => {
  signIn('lead2');
  cy.visit('/projects/form-checker');
  openFold('Set the launch date').within(() => {
    cy.get('input[name=launchOn]').type(inDays(30));
    cy.contains('button', 'Set it').click();
  });
  cy.contains('dt', 'Launch').parent().should('not.contain', 'No launch date yet');
  cy.contains('summary', 'the launch date').should('not.exist');

  signIn('head');
  cy.visit('/projects/form-checker');
  openFold('Move the launch date').within(() => {
    cy.get('input[name=launchOn]').clear().type(inDays(40));
    cy.get('input[name=reason]').type('Waiting for the templates');
    cy.contains('button', 'Move it').click();
  });
  cy.contains('moved 1 time');
});

it('fits on phones, tablets and desktops without scrolling sideways', () => {
  signIn('boss');
  for (const [path, text] of [
    ['/', 'Nothing is planned in Sprint 2.'],
    ['/projects/study-hub', 'Is it live?'],
    ['/sprints', 'Every team is in'],
  ] as const) {
    for (const width of [375, 768, 1280]) {
      cy.viewport(width, 740);
      cy.visit(path);
      cy.contains(text);
      // Phones scroll the whole page. Wider screens scroll only the part below the header.
      cy.get('html, main > header + *').each(($el) => {
        const el = $el[0] as HTMLElement;
        expect(el.scrollWidth, `${path} at ${width}px`).to.be.at.most(el.clientWidth);
      });
    }
  }
});

it('adds members by hand while LSCS Core is off, and can remove their access', () => {
  signIn('boss');
  cy.visit('/admin');
  openFold('Add members').within(() => {
    cy.get('textarea[name=members]').type('Dana Cruz, dana@dlsu.edu.ph\nbad line');
    cy.contains('button', 'Add them').click();
    cy.get('[role=alert]').should('contain', 'Line 2');
    cy.get('textarea[name=members]').clear().type('Dana Cruz, dana@dlsu.edu.ph, dana-gh');
    cy.contains('button', 'Add them').click();
    cy.contains('Saved.');
  });
  // A person's own section, not the form the name was typed into.
  const personFold = (name: string) => cy.contains('summary', name).parent();
  cy.contains('summary', 'Dana Cruz').click();
  personFold('Dana Cruz').within(() => {
    cy.get('input[name=githubLogin]').should('have.value', 'dana-gh');
    cy.contains('button', 'Remove their access').click();
  });
  cy.contains('summary', 'Dana Cruz (no longer active)');
  // Nobody can lock themselves out.
  cy.contains('summary', 'Billie Santos').click();
  personFold('Billie Santos').contains('button', 'Save roles');
  personFold('Billie Santos')
    .contains('button', /their access/)
    .should('not.exist');
});
