import type { SliSpecScenario } from '../specTypes'

export const INKWELL_PUBLISH_SLI_SPECS: SliSpecScenario = {
  id: 'publish-sli-specs',
  title: 'SLI specifications for Inkwell Publish',
  product: 'Inkwell Publish',
  description:
    'Inkwell Publish turns a notebook into a public site that readers follow. For each of its four user journeys, choose the type of SLI, whether it counts requests or windows of time, and where to measure it. Last month’s failures are listed under each journey: a measuring point is only as good as the failures it would have seen.',
  seed: 1185,
  journeys: [
    {
      id: 'read-a-page',
      title: 'A reader opens a published page',
      summary:
        'Someone follows a link to a post on a writer’s Publish site and the page loads. Readers are anonymous and arrive from anywhere.',
      pathNote:
        'Browser → load balancer → `pages` (six copies) → database. The load balancer sends traffic only to copies that pass its health check, and answers `503` itself when none do.',
      trafficNote:
        'About two million page requests a day, around the clock, busiest on weekday mornings.',
      answer: { sliType: 'availability', basis: 'request-based', point: 'load-balancer' },
      specification: 'The proportion of valid page requests served successfully.',
      implementation:
        'The proportion of `GET` requests for published pages that get a response other than `5xx`, counted from the load balancer’s request log.',
      blindSpot:
        'The load balancer cannot count a request that never reaches it: a DNS failure, or a reader’s network that blocks Inkwell, shows up as less traffic, not as errors. A probe from outside covers that gap.',
      typeNotes: {
        availability:
          'What a reader felt in both failures was no page at all. Availability counts exactly that: valid requests that were served.',
        latency:
          'Speed matters once the page arrives, and a second SLI can cover it. In both of last month’s failures the page did not arrive, and a latency SLI over successful responses counts neither.',
        freshness:
          'Nothing a reader was sent was out of date. Freshness is for data that arrives on time and old.',
        correctness:
          'No reader was shown a wrong page. They were shown an error, and that is availability.',
      },
      basisNotes: {
        'request-based':
          'Each failed request is one reader who did not get the page, and there are plenty of requests to count at every hour. Counting them weighs a failure by how many readers it reached.',
        'window-based':
          'A minute is good or bad as a whole, so a minute in which 2% of pages failed has to count as all good or all bad. With two million requests a day there is no need to round like that.',
      },
      pointNotes: {
        client:
          'A script in the page reports only from pages that loaded. The load balancer’s bare `503` page and the application’s error page carry no script, so the readers who failed are the ones who reported nothing.',
        'load-balancer':
          'Every request that reached Inkwell is in its log with the response that went back, whether a `pages` copy wrote the response or the load balancer did.',
        server:
          'The `pages` copies can only count requests they were given. While the load balancer had no healthy copy to send to, their own error rate was a clean zero.',
        probe:
          'A probe loads the pages it was told to load. It caught the 18 minutes when nothing was served, and missed a day of failures on pages it never asked for.',
      },
      failures: [
        {
          id: 'no-healthy-upstream',
          title: 'No healthy upstream',
          summary:
            'A change to the health-check path took all six `pages` copies out of rotation for 18 minutes. The load balancer answered every request with its own `503`.',
          seenBy: ['load-balancer', 'probe'],
          explanation:
            'The load balancer logged every `503` it wrote, and the probe got one each minute. No request reached `pages`, so the server counted no errors. The `503` page has no script in it, so the client reported nothing.',
        },
        {
          id: 'long-threads-fail',
          title: 'Posts with long comment threads fail',
          summary:
            'After a release, any post with more than 500 comments returned a `500` for 26 hours: about 2% of page requests, and the most popular posts.',
          seenBy: ['load-balancer', 'server'],
          explanation:
            'The server wrote each `500` and the load balancer logged it going out. The probe loads one short test post, which worked throughout. The error page has no script in it, so the client reported nothing.',
        },
      ],
    },
    {
      id: 'open-the-editor',
      title: 'A writer opens the editor and starts typing',
      summary:
        'A signed-in writer opens a draft. The journey is done when the editor accepts a keystroke, not when the first response arrives.',
      pathNote:
        'Browser → load balancer → `editor` → database, then about two megabytes of script that the browser has to download, parse and run before the editor works.',
      trafficNote:
        'About 300,000 editor opens a day, all from signed-in writers using Inkwell’s own web app, on laptops of every age.',
      answer: { sliType: 'latency', basis: 'request-based', point: 'client' },
      specification: 'The proportion of valid editor opens that become usable quickly enough.',
      implementation:
        'The proportion of editor opens in which the editor accepts input within 3 seconds of the click, timed in the browser and reported by the editor’s own script.',
      blindSpot:
        'Client reports come only from sessions that got far enough to run the script, and not from writers whose browser blocks the report. An editor that never loads is missing data, so pair this with an availability SLI at the load balancer.',
      typeNotes: {
        availability:
          'The editor did open, every time. What writers complained about was the wait, and an availability SLI stayed at 100% through both failures.',
        latency:
          'The journey has a clock on it: click to first keystroke. Latency counts the opens that beat a threshold on that clock.',
        freshness:
          'The draft that opened was the latest one. Freshness is about the age of the data, not how long the writer waited for it.',
        correctness:
          'The right draft opened with the right text. It opened late, and that is latency.',
      },
      basisNotes: {
        'request-based':
          'Every editor open is an event with its own duration, and there are 300,000 a day. Counting the ones under the threshold says what share of writers waited too long.',
        'window-based':
          'Slowness here depended on the writer’s laptop and the size of their account, not on the minute. Any minute holds fast and slow opens together, and a window has to call the whole minute one or the other.',
      },
      pointNotes: {
        client:
          'Only the browser knows when the editor became usable. The script timed both failures, on the writers’ real laptops.',
        'load-balancer':
          'The load balancer times the response, and the response was as fast as ever. The seconds a browser spent on a larger script happened after its measurement ended.',
        server:
          'The server’s clock stops when it sends the last byte. It saw the slow draft list, and nothing of what the browser did next.',
        probe:
          'The probe opens the editor in a real browser, on a fast machine in a data center with a three-draft test account. Both failures needed an ordinary laptop or a large account.',
      },
      failures: [
        {
          id: 'heavy-bundle',
          title: 'The editor’s script doubles in size',
          summary:
            'A release added a spell-checking library to the editor’s script. Every response stayed under 100 ms; time to first keystroke went from 1.2 seconds to about 7 on an ordinary laptop, for five days.',
          seenBy: ['client'],
          explanation:
            'The extra time was spent in the browser, after the load balancer and the server had finished. The probe’s fast machine ran the larger script in under 2 seconds and stayed green. Only the client’s own timing moved.',
        },
        {
          id: 'slow-draft-list',
          title: 'Slow draft list for large accounts',
          summary:
            'A dropped database index made the draft list take 4 seconds to load for writers with more than 1,000 drafts, for two days.',
          seenBy: ['client', 'load-balancer', 'server'],
          explanation:
            'This one was slow on the server, so the server, the load balancer and the client all timed it. The probe’s test account has three drafts and never ran the slow query.',
        },
      ],
    },
    {
      id: 'new-post-in-feed',
      title: 'A subscriber’s feed shows the newest posts',
      summary:
        'A subscriber opens their feed and expects every post their publications have put out, up to a few minutes ago.',
      pathNote:
        'Publish → queue (16 partitions, one per group of publications) → indexer → feed index. The `feed` service answers from the index and knows, for each partition it read, how far behind the index is.',
      trafficNote:
        'About 800,000 feed requests a day. Every one is answered from the index in a few milliseconds, whatever state the index is in.',
      answer: { sliType: 'freshness', basis: 'request-based', point: 'server' },
      specification:
        'The proportion of valid feed requests answered from data fresher than a threshold.',
      implementation:
        'The proportion of feed requests for which every partition the `feed` service read was less than 5 minutes behind, counted by `feed` itself from the index’s watermarks.',
      blindSpot:
        'The `feed` service is grading its own work: if its watermark is wrong, so is the SLI, and a request that never reaches `feed` is not counted at all. A probe that publishes a test post and waits for it checks the watermark from outside.',
      typeNotes: {
        availability:
          'Every feed request succeeded. A feed that is missing this morning’s post is still a `200`, so availability stayed at 100%.',
        latency:
          'Every feed request was answered in milliseconds. What arrived late was the data, and no request timer measures that.',
        freshness:
          'The feed was served quickly and was true as far as it went, but it was old. Freshness counts the requests served from data newer than a threshold.',
        correctness:
          'Nothing in the feed was wrong, and the missing posts turned up later. Right but late is freshness. Correctness is for answers that are wrong and stay wrong.',
      },
      basisNotes: {
        'request-based':
          'A stale feed hurts when somebody opens it. Counting requests weighs three bad hours by how many subscribers actually read a stale feed, and `feed` can judge every request it serves.',
        'window-based':
          'Counting minutes when any partition lagged calls three hours bad for everyone, though fifteen partitions in sixteen were fine. The requests are there to be counted, and they say who was affected.',
      },
      pointNotes: {
        client:
          'The browser was handed a complete, well-formed feed. It has no way to know a post is missing from it.',
        'load-balancer':
          'The load balancer logged a fast `200` for every feed request. How old the data inside the response was is not in its log.',
        server:
          'The `feed` service is the only place that knows how far behind each partition is, and it can check that on every request it answers.',
        probe:
          'The probe publishes a test post and waits for it in a test feed. That measures one publication, on one partition, and the stalled partition was a different one.',
      },
      failures: [
        {
          id: 'stuck-partition',
          title: 'One queue partition stalls',
          summary:
            'Partition 11 of the queue stopped being read for 3 hours. Posts from one publication in sixteen did not reach feeds until it was restarted.',
          seenBy: ['server'],
          explanation:
            'The `feed` service saw partition 11’s watermark fall behind on every request that read it. The probe’s test publication lives on partition 3, and its posts kept arriving in under a minute. The load balancer and the client saw fast, successful responses.',
        },
        {
          id: 'monday-backlog',
          title: 'Monday morning backlog',
          summary:
            'A burst of scheduled posts at 9:00 on a Monday left the indexer 25 minutes behind on every partition for an hour.',
          seenBy: ['server', 'probe'],
          explanation:
            'Every partition was behind, so the probe’s test post was late too, and `feed` saw old watermarks everywhere. The load balancer and the client still saw fast, successful responses.',
        },
      ],
    },
    {
      id: 'earnings-statement',
      title: 'A writer checks this month’s earnings',
      summary:
        'A writer with paying subscribers opens the earnings page and reads one number: what they have been paid this month. They plan their rent around it.',
      pathNote:
        'Browser → load balancer → `earnings` → database. `earnings` adds up the month’s payments, converting each from the subscriber’s currency.',
      trafficNote:
        'About 4,000 views a day, bunched at the end of the month and close to none overnight. Nobody outside the writer can tell whether the number on a given view was right.',
      answer: { sliType: 'correctness', basis: 'window-based', point: 'probe' },
      specification: 'The proportion of earnings statements that show the correct total.',
      implementation:
        'The proportion of minutes in which a probe’s request for a test publication’s statement, with payments in three currencies, returned the total worked out for it in advance.',
      blindSpot:
        'A probe sees only what its test publication exercises. A bug that needs a refund, or a fourth currency, passes until the test publication has one, so the test data has to grow with every correctness bug found.',
      typeNotes: {
        availability:
          'The page loaded every time with a number on it. An availability SLI calls a wrong total a success.',
        latency: 'The wrong total arrived as quickly as the right one would have.',
        freshness:
          'The total was up to date and wrong. Waiting would not have fixed it, and that is the difference between stale and incorrect.',
        correctness:
          'The journey fails when the number is wrong, however fast and fresh it is. Correctness counts the answers that were right.',
      },
      basisNotes: {
        'request-based':
          'There is no way to mark a real request good or bad: nobody knows the true total for it at the time. The only events that can be judged are the probe’s own, and those arrive on a schedule, not with the traffic.',
        'window-based':
          'The probe runs once a minute, so each minute is the event: good if that run’s total matched. It also keeps measuring at 3 a.m., when there are no real views to count.',
      },
      pointNotes: {
        client:
          'The browser showed the number it was given. It cannot know what the number should have been.',
        'load-balancer':
          'The load balancer logged a `200` and a response size. A wrong total is the same size as a right one.',
        server:
          'The server computed the wrong total and believed it. Code cannot count its own mistakes without a second, independent answer to compare with.',
        probe:
          'The probe is the one client that knows the right answer in advance, because it asks about a test publication whose total was worked out by hand.',
      },
      failures: [
        {
          id: 'currency-rounding',
          title: 'Converted payments rounded down',
          summary:
            'A release rounded each converted payment down before adding them up. For two days, writers with subscribers paying in other currencies saw totals up to 3% low. Every response was a fast `200`.',
          seenBy: ['probe'],
          explanation:
            'The probe’s test publication has payments in three currencies and a total worked out in advance, so its check failed within a minute of the release. The client, the load balancer and the server each saw a fast, successful response with a number in it.',
        },
      ],
    },
  ],
  lines: [
    {
      speaker: 'morgan',
      text: 'Product wants an SLO on Publish by the end of the quarter. Before anyone argues about nines, we need to say what we are counting, for each thing a user comes here to do.',
    },
    {
      speaker: 'kai',
      text: 'I put last month’s incident reviews under each journey. Every one of them was green on some dashboard while it happened. Pick the measuring point that would not have been.',
    },
  ],
}
